import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroDaApi, type CodigoErro } from '../api/erro';
import type { EventoDaFila } from '../tentativa/FilaDeRespostas';
import {
  criarFilaEmMemoria,
  ESPERAS_DO_REENVIO_MS,
  TETO_DO_RETRY_AFTER_S,
} from '../tentativa/filaEmMemoria';
import { resultadoDoEnvio } from '../tentativa/resultadoDoEnvio';

// Mapeador puro e fila de respostas em memória (D254 e D255). Conteúdo FICTÍCIO.

const erro = (
  status: number,
  codigo: string | null,
  extras: ConstructorParameters<typeof ErroDaApi>[2] = {},
) => new ErroDaApi(status, codigo as CodigoErro | null, extras);

describe('resultadoDoEnvio (mapeador puro: o único lugar que lê status e codigo)', () => {
  const salva = { questaoId: 'q', alternativa: 'A', tempoGastoMs: null };

  it.each([
    ['200 com a resposta salva', salva, { tipo: 'salva' }],
    [
      '200 que traz campos a mais (a saída nunca é correção)',
      { ...salva, correta: true, gabarito: 'B' },
      { tipo: 'salva' },
    ],
    ['200 em branco', { ...salva, alternativa: null }, { tipo: 'salva' }],
    [
      '409 TENTATIVA_ENCERRADA, motivo EXPIRADA',
      erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo: 'EXPIRADA' } }),
      { tipo: 'encerrada', motivo: 'EXPIRADA' },
    ],
    [
      '409 TENTATIVA_ENCERRADA, motivo FINALIZADA',
      erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo: 'FINALIZADA' } }),
      { tipo: 'encerrada', motivo: 'FINALIZADA' },
    ],
    [
      '409 TENTATIVA_ENCERRADA sem motivo ou com motivo desconhecido',
      erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo: 'OUTRO' } }),
      { tipo: 'encerrada', motivo: null },
    ],
    [
      '409 de outro código não é encerramento',
      erro(409, 'CONFLITO'),
      { tipo: 'rejeitada', codigo: 'CONFLITO' },
    ],
    [
      '404 QUESTAO_NAO_ENCONTRADA',
      erro(404, 'QUESTAO_NAO_ENCONTRADA'),
      { tipo: 'questaoDesconhecida' },
    ],
    [
      '404 TENTATIVA_NAO_ENCONTRADA',
      erro(404, 'TENTATIVA_NAO_ENCONTRADA'),
      { tipo: 'tentativaDesconhecida' },
    ],
    [
      '404 de outro código',
      erro(404, 'RECURSO_NAO_ENCONTRADO'),
      { tipo: 'rejeitada', codigo: 'RECURSO_NAO_ENCONTRADO' },
    ],
    [
      '400 VALIDACAO_FALHOU',
      erro(400, 'VALIDACAO_FALHOU'),
      { tipo: 'rejeitada', codigo: 'VALIDACAO_FALHOU' },
    ],
    [
      '400 CORPO_ILEGIVEL',
      erro(400, 'CORPO_ILEGIVEL'),
      { tipo: 'rejeitada', codigo: 'CORPO_ILEGIVEL' },
    ],
    ['400 sem código', erro(400, null), { tipo: 'rejeitada', codigo: null }],
    ['401 que sobrou depois do middleware', erro(401, 'NAO_AUTENTICADO'), { tipo: 'semSessao' }],
    ['403', erro(403, 'ACESSO_NEGADO'), { tipo: 'semPermissao' }],
    [
      '429 com Retry-After',
      erro(429, 'LIMITE_EXCEDIDO', { esperarSegundos: 7 }),
      { tipo: 'tentarDepois', segundos: 7, motivo: 'limite' },
    ],
    [
      '429 sem Retry-After',
      erro(429, 'LIMITE_EXCEDIDO'),
      { tipo: 'tentarDepois', segundos: null, motivo: 'limite' },
    ],
    [
      '503 RECURSO_OCUPADO com Retry-After',
      erro(503, 'RECURSO_OCUPADO', { esperarSegundos: 5 }),
      { tipo: 'tentarDepois', segundos: 5, motivo: 'ocupado' },
    ],
    [
      '500',
      erro(500, 'ERRO_INTERNO'),
      { tipo: 'tentarDepois', segundos: null, motivo: 'servidor' },
    ],
    [
      '502 sem código',
      erro(502, null),
      { tipo: 'tentarDepois', segundos: null, motivo: 'servidor' },
    ],
    [
      'falha de rede (TypeError)',
      new TypeError('fetch failed'),
      { tipo: 'tentarDepois', segundos: null, motivo: 'rede' },
    ],
    [
      'tempo esgotado (AbortError)',
      new DOMException('x', 'AbortError'),
      { tipo: 'tentarDepois', segundos: null, motivo: 'rede' },
    ],
    [
      'lançou algo que não é erro',
      'texto',
      { tipo: 'tentarDepois', segundos: null, motivo: 'rede' },
    ],
    ['lançou null', null, { tipo: 'tentarDepois', segundos: null, motivo: 'rede' }],
    [
      'objeto que não é resposta salva',
      { qualquer: 1 },
      { tipo: 'tentarDepois', segundos: null, motivo: 'rede' },
    ],
  ])('deve mapear: %s', (_nome, entrada, esperado) => {
    expect(resultadoDoEnvio(entrada)).toEqual(esperado);
  });

  it('deve decidir pelo codigo e nunca pela mensagem do servidor', () => {
    const enganado = erro(409, 'CONFLITO');
    Object.defineProperty(enganado, 'message', { value: 'TENTATIVA_ENCERRADA' });

    expect(resultadoDoEnvio(enganado)).toEqual({ tipo: 'rejeitada', codigo: 'CONFLITO' });
  });
});

/** Um servidor de mentira controlável: cada chamada de `enviar` fica esperando até o teste responder. */
function criarEnvioControlado() {
  const chamadas: { questaoId: string; alternativa: string | null }[] = [];
  const respostas: ((resultado: { ok: unknown } | { erro: unknown }) => void)[] = [];
  const enviar = (questaoId: string, alternativa: string | null) => {
    chamadas.push({ questaoId, alternativa });
    return new Promise<unknown>((resolver, rejeitar) => {
      respostas.push((r) => ('ok' in r ? resolver(r.ok) : rejeitar(r.erro)));
    });
  };
  const ok = (indice = respostas.length - 1) =>
    respostas[indice]?.({ ok: { questaoId: 'x', alternativa: 'A', tempoGastoMs: null } });
  const falha = (e: unknown, indice = respostas.length - 1) => respostas[indice]?.({ erro: e });
  return { chamadas, enviar, ok, falha };
}

const sem = async () => {
  // deixa as promessas pendentes (then encadeados) rodarem
  await vi.advanceTimersByTimeAsync(0);
};

describe('fila de respostas em memória', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function montar(
    extra: { contaAtual?: () => string | null; aoEvento?: (e: EventoDaFila) => void } = {},
  ) {
    const envio = criarEnvioControlado();
    const fila = criarFilaEmMemoria({
      contaId: 'conta-a',
      tentativaId: 'tentativa-1',
      enviar: envio.enviar,
      contaAtual: extra.contaAtual ?? (() => 'conta-a'),
      aoEvento: extra.aoEvento,
    });
    return { fila, ...envio };
  }

  it('deve enviar ao registrar, passar por enviando e só então chegar a salva', async () => {
    const { fila, chamadas, ok } = montar();

    fila.registrar('q1', 'B');

    expect(chamadas).toEqual([{ questaoId: 'q1', alternativa: 'B' }]);
    expect(fila.estadoDe('q1').estado).toBe('enviando'); // NUNCA "salva" antes do servidor confirmar
    expect(fila.pendentes()).toEqual(['q1']);
    ok();
    await sem();
    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'salva', escolha: 'B' });
    expect(fila.pendentes()).toEqual([]);
  });

  it('deve dizer "vazia" para uma questão nunca respondida', () => {
    const { fila } = montar();

    expect(fila.estadoDe('qualquer')).toMatchObject({ estado: 'vazia', escolha: undefined });
  });

  it('deve deixar em branco enviando null', async () => {
    const { fila, chamadas, ok } = montar();

    fila.registrar('q1', null);
    ok();
    await sem();

    expect(chamadas).toEqual([{ questaoId: 'q1', alternativa: null }]);
    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'salva', escolha: null });
  });

  it('deve manter UMA requisição em voo por questão e enviar a escolha mais nova depois (a última vence)', async () => {
    const { fila, chamadas, ok } = montar();

    fila.registrar('q1', 'B');
    fila.registrar('q1', 'C');
    fila.registrar('q1', 'D');
    expect(chamadas).toHaveLength(1); // só a primeira saiu

    ok(0); // a resposta velha (B) chega com D já escolhida
    await sem();

    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'enviando', escolha: 'D' }); // NÃO virou "salva" com B
    expect(chamadas.map((c) => c.alternativa)).toEqual(['B', 'D']);
    ok(1);
    await sem();
    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'salva', escolha: 'D' });
  });

  it('deve não duplicar o envio quando a mesma escolha é registrada de novo (duplo clique)', async () => {
    const { fila, chamadas, ok } = montar();

    fila.registrar('q1', null);
    fila.registrar('q1', null);
    ok();
    await sem();
    fila.registrar('q1', null); // já confirmada: nada a enviar

    expect(chamadas).toHaveLength(1);
    expect(fila.estadoDe('q1').estado).toBe('salva');
  });

  it('deve enviar uma vez só quando o aluno vai de A para B e volta a A durante o envio de A', async () => {
    const { fila, chamadas, ok } = montar();

    fila.registrar('q1', 'A');
    fila.registrar('q1', 'B');
    fila.registrar('q1', 'A');
    ok(0);
    await sem();

    expect(chamadas.map((c) => c.alternativa)).toEqual(['A']);
    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'salva', escolha: 'A' });
  });

  it('deve tratar cada questão por si (uma requisição por questão)', async () => {
    const { fila, chamadas } = montar();

    fila.registrar('q1', 'A');
    fila.registrar('q2', 'B');

    expect(chamadas.map((c) => c.questaoId)).toEqual(['q1', 'q2']);
  });

  it('deve só preencher com o servidor as questões sem escolha local (restaurar)', async () => {
    const { fila, chamadas } = montar();
    fila.registrar('q1', 'B'); // local, em envio

    fila.restaurar([
      { questaoId: 'q1', alternativa: 'A' }, // mais velha: NÃO sobrescreve a escolha local
      { questaoId: 'q2', alternativa: 'C' },
      { questaoId: 'q3', alternativa: null },
    ]);

    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'enviando', escolha: 'B' });
    expect(fila.estadoDe('q2')).toMatchObject({ estado: 'salva', escolha: 'C' });
    expect(fila.estadoDe('q3')).toMatchObject({ estado: 'salva', escolha: null });
    expect(chamadas).toHaveLength(1); // restaurar nunca envia nada
    expect(fila.temEscolhaLocal()).toBe(true);
  });

  it('deve não contar o que veio do servidor como escolha local', () => {
    const { fila } = montar();

    fila.restaurar([{ questaoId: 'q2', alternativa: 'C' }]);

    expect(fila.temEscolhaLocal()).toBe(false);
  });

  it('deve usar a chave lógica contaId:tentativaId:questaoId e nunca misturar contas', async () => {
    const { fila: a, chamadas: chamadasA } = montar();
    a.registrar('q1', 'A');
    const outra = criarFilaEmMemoria({
      contaId: 'conta-b',
      tentativaId: 'tentativa-1',
      enviar: () => new Promise(() => undefined),
      contaAtual: () => 'conta-b',
    });

    expect(outra.estadoDe('q1').estado).toBe('vazia'); // o registro da conta A não é da conta B
    expect(chamadasA).toHaveLength(1);
  });

  describe('reenvio', () => {
    it('deve reenviar sozinho com espera crescente (1, 2, 4, 8 e 15 s, teto de 15 s) por rede e 5xx', async () => {
      const { fila, chamadas, falha } = montar();
      fila.registrar('q1', 'A');
      expect(ESPERAS_DO_REENVIO_MS).toEqual([1000, 2000, 4000, 8000, 15_000]);

      for (const [n, espera] of [1000, 2000, 4000, 8000, 15_000, 15_000, 15_000].entries()) {
        falha(n % 2 === 0 ? new TypeError('rede') : erro(500, 'ERRO_INTERNO'));
        await sem();
        expect(fila.estadoDe('q1')).toMatchObject({
          estado: 'erro',
          reenviaEmSegundos: espera / 1000,
        });
        expect(chamadas).toHaveLength(n + 1);
        await vi.advanceTimersByTimeAsync(espera - 1);
        expect(chamadas).toHaveLength(n + 1); // ainda esperando
        await vi.advanceTimersByTimeAsync(1);
        expect(chamadas).toHaveLength(n + 2); // reenviou na hora certa
        expect(fila.estadoDe('q1').estado).toBe('enviando');
      }
    });

    it('deve marcar o motivo: rede ou servidor', async () => {
      const { fila, falha } = montar();
      fila.registrar('q1', 'A');
      falha(new TypeError('rede'));
      await sem();
      expect(fila.estadoDe('q1').motivoDoErro).toBe('rede');

      fila.tentarAgora('q1');
      falha(erro(500, 'ERRO_INTERNO'));
      await sem();
      expect(fila.estadoDe('q1').motivoDoErro).toBe('servidor');
    });

    it('deve esperar exatamente o Retry-After no 429 e no 503', async () => {
      const { fila, chamadas, falha } = montar();
      fila.registrar('q1', 'A');

      falha(erro(429, 'LIMITE_EXCEDIDO', { esperarSegundos: 7 }));
      await sem();
      expect(fila.estadoDe('q1')).toMatchObject({ motivoDoErro: 'limite', reenviaEmSegundos: 7 });
      await vi.advanceTimersByTimeAsync(6999);
      expect(chamadas).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(chamadas).toHaveLength(2);

      falha(erro(503, 'RECURSO_OCUPADO', { esperarSegundos: 3 }));
      await sem();
      expect(fila.estadoDe('q1')).toMatchObject({ motivoDoErro: 'ocupado', reenviaEmSegundos: 3 });
      await vi.advanceTimersByTimeAsync(3000);
      expect(chamadas).toHaveLength(3);
    });

    it('deve limitar um Retry-After absurdo ao teto', async () => {
      const { fila, falha } = montar();
      fila.registrar('q1', 'A');

      falha(erro(503, 'RECURSO_OCUPADO', { esperarSegundos: 999_999 }));
      await sem();

      expect(fila.estadoDe('q1').reenviaEmSegundos).toBe(TETO_DO_RETRY_AFTER_S);
    });

    it('deve usar a espera crescente quando o 429 vem sem Retry-After', async () => {
      const { fila, falha } = montar();
      fila.registrar('q1', 'A');

      falha(erro(429, 'LIMITE_EXCEDIDO'));
      await sem();

      expect(fila.estadoDe('q1')).toMatchObject({ motivoDoErro: 'limite', reenviaEmSegundos: 1 });
    });

    it('deve reenviar já com "Tentar agora", sem esperar o tempo agendado', async () => {
      const { fila, chamadas, falha } = montar();
      fila.registrar('q1', 'A');
      falha(new TypeError('rede'));
      await sem();

      fila.tentarAgora('q1');

      expect(chamadas).toHaveLength(2);
      expect(fila.estadoDe('q1').estado).toBe('enviando');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(chamadas).toHaveLength(2); // o reenvio agendado foi cancelado
    });

    it('deve voltar a zerar a espera depois de um envio que dá certo', async () => {
      const { fila, falha, ok } = montar();
      fila.registrar('q1', 'A');
      falha(new TypeError('rede'));
      await sem();
      await vi.advanceTimersByTimeAsync(1000);
      falha(new TypeError('rede'));
      await sem();
      expect(fila.estadoDe('q1').reenviaEmSegundos).toBe(2);
      await vi.advanceTimersByTimeAsync(2000);
      ok();
      await sem();
      fila.registrar('q1', 'B');
      falha(new TypeError('rede'));
      await sem();

      expect(fila.estadoDe('q1').reenviaEmSegundos).toBe(1);
    });

    it('deve enviar já uma escolha nova mesmo com um reenvio agendado', async () => {
      const { fila, chamadas, falha } = montar();
      fila.registrar('q1', 'A');
      falha(new TypeError('rede'));
      await sem();

      fila.registrar('q1', 'B');

      expect(chamadas.map((c) => c.alternativa)).toEqual(['A', 'B']);
    });

    it('deve não reenviar sozinho o que foi rejeitado (400): é defeito, repetir não adianta', async () => {
      const { fila, chamadas, falha } = montar();
      fila.registrar('q1', 'A');

      falha(erro(400, 'VALIDACAO_FALHOU'));
      await sem();
      await vi.advanceTimersByTimeAsync(120_000);

      expect(fila.estadoDe('q1')).toMatchObject({ estado: 'erro', motivoDoErro: 'rejeitada' });
      expect(chamadas).toHaveLength(1);
      fila.tentarAgora('q1'); // só se o aluno pedir
      expect(chamadas).toHaveLength(2);
    });

    it.each([
      [erro(403, 'ACESSO_NEGADO'), 'permissao'],
      [erro(401, 'NAO_AUTENTICADO'), 'sessao'],
    ])('deve parar de reenviar em %#', async (e, motivo) => {
      const { fila, chamadas, falha } = montar();
      fila.registrar('q1', 'A');

      falha(e);
      await sem();
      await vi.advanceTimersByTimeAsync(120_000);

      expect(fila.estadoDe('q1').motivoDoErro).toBe(motivo);
      expect(chamadas).toHaveLength(1);
    });
  });

  describe('encerramento, desligamento e conta', () => {
    it('deve travar, parar os reenvios e marcar como não contada o que não chegou (409 ENCERRADA)', async () => {
      const eventos: EventoDaFila[] = [];
      const { fila, chamadas, falha } = montar({ aoEvento: (e) => eventos.push(e) });
      fila.registrar('q1', 'A');
      falha(new TypeError('rede')); // q1 aguarda reenvio
      await sem();
      fila.registrar('q2', 'B');

      falha(erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo: 'EXPIRADA' } }), 1);
      await sem();

      expect(fila.encerramento()).toEqual({ motivo: 'EXPIRADA' });
      expect(fila.estadoDe('q1')).toMatchObject({
        estado: 'naoContada',
        motivoDoEncerramento: 'EXPIRADA',
      });
      expect(fila.estadoDe('q2')).toMatchObject({
        estado: 'naoContada',
        motivoDoEncerramento: 'EXPIRADA',
      });
      expect(eventos).toEqual([{ tipo: 'encerrada', motivo: 'EXPIRADA' }]);
      const antes = chamadas.length;
      await vi.advanceTimersByTimeAsync(120_000); // nenhum reenvio depois de encerrar
      expect(chamadas).toHaveLength(antes);
      fila.registrar('q3', 'C'); // e nada novo sai
      expect(chamadas).toHaveLength(antes);
    });

    it('deve manter como salva a resposta que estava a caminho e o servidor aceitou antes do encerramento', async () => {
      const { fila, ok } = montar();
      fila.registrar('q1', 'A');
      fila.registrar('q2', 'B');

      fila.encerrar('FINALIZADA');
      expect(fila.estadoDe('q1').estado).toBe('enviando'); // ainda esperando a própria resposta
      ok(0);
      await sem();

      expect(fila.estadoDe('q1')).toMatchObject({ estado: 'salva' });
    });

    it('deve marcar como não contada a resposta que estava a caminho e o servidor recusou', async () => {
      const { fila, falha } = montar();
      fila.registrar('q1', 'A');
      fila.encerrar('FINALIZADA');

      falha(erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo: 'FINALIZADA' } }));
      await sem();

      expect(fila.estadoDe('q1')).toMatchObject({
        estado: 'naoContada',
        motivoDoEncerramento: 'FINALIZADA',
      });
    });

    it('deve avisar a tela quando a questão não é desta tentativa (404) e parar só essa questão', async () => {
      const eventos: EventoDaFila[] = [];
      const { fila, chamadas, falha } = montar({ aoEvento: (e) => eventos.push(e) });
      fila.registrar('q1', 'A');

      falha(erro(404, 'QUESTAO_NAO_ENCONTRADA'));
      await sem();
      await vi.advanceTimersByTimeAsync(60_000);

      expect(fila.estadoDe('q1')).toMatchObject({ estado: 'erro', motivoDoErro: 'questao' });
      expect(eventos).toEqual([{ tipo: 'questaoDesconhecida' }]);
      expect(chamadas).toHaveLength(1);
    });

    it('deve descartar tudo e avisar a tela quando a tentativa não existe (404)', async () => {
      const eventos: EventoDaFila[] = [];
      const { fila, falha } = montar({ aoEvento: (e) => eventos.push(e) });
      fila.registrar('q1', 'A');

      falha(erro(404, 'TENTATIVA_NAO_ENCONTRADA'));
      await sem();

      expect(eventos).toEqual([{ tipo: 'tentativaDesconhecida' }]);
      expect(fila.pendentes()).toEqual([]);
    });

    it('deve parar os reenvios e descartar o que estava só em memória ao descarregar', async () => {
      const { fila, chamadas, falha } = montar();
      fila.registrar('q1', 'A');
      falha(new TypeError('rede'));
      await sem();

      fila.descarregar();
      await vi.advanceTimersByTimeAsync(120_000);

      expect(chamadas).toHaveLength(1);
      expect(fila.pendentes()).toEqual([]);
      expect(fila.estadoDe('q1').estado).toBe('vazia');
      fila.registrar('q2', 'B'); // descarregada: não envia mais
      expect(chamadas).toHaveLength(1);
    });

    it('deve ignorar a resposta que chega depois de descarregar', async () => {
      const { fila, ok } = montar();
      fila.registrar('q1', 'A');

      fila.descarregar();
      ok();
      await sem();

      expect(fila.estadoDe('q1').estado).toBe('vazia');
    });

    it('deve NÃO enviar o pendente quando a conta da aba mudou (S-conta)', async () => {
      let conta: string | null = 'conta-a';
      const { fila, chamadas, falha } = montar({ contaAtual: () => conta });
      fila.registrar('q1', 'A');
      falha(erro(503, 'RECURSO_OCUPADO', { esperarSegundos: 2 })); // fica um reenvio agendado
      await sem();

      conta = 'conta-b'; // outro aluno entrou neste navegador
      await vi.advanceTimersByTimeAsync(10_000);

      expect(chamadas).toHaveLength(1); // o pendente da conta A nunca sai com a sessão da conta B
      expect(fila.pendentes()).toEqual([]);
    });

    it('deve NÃO enviar nada novo quando a aba já não tem conta (sessão encerrada)', () => {
      const { fila, chamadas } = montar({ contaAtual: () => null });

      fila.registrar('q1', 'A');

      expect(chamadas).toHaveLength(0);
    });
  });
});
