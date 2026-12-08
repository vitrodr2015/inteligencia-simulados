import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroDaApi, type CodigoErro } from '../api/erro';
import {
  criarAmostra,
  criarRelogioDoServidor,
  type RelogioLocal,
} from '../relogio/relogioDoServidor';
import {
  criarFimDoTempo,
  ESPERA_DOS_ENVIOS_MS,
  LIMITE_PARA_RESSINCRONIZAR_MS,
  TEMPO_DO_GET_DO_FIM_MS,
  type ConferenciaDoServidor,
} from '../tentativa/fimDoTempo';
import {
  criarFinalizador,
  MAXIMO_DE_REENVIOS_DO_FINALIZAR,
  type Finalizador,
  type ResultadoFinal,
} from '../tentativa/finalizar';
import { criarFilaEmMemoria } from '../tentativa/filaEmMemoria';
import { resultadoDoFinalizar } from '../tentativa/resultadoDoEnvio';

// O finalizar (D260) e a sequência do 0:00 (D259), no nível dos módulos, com relógio falso. Conteúdo FICTÍCIO.

const erro = (
  status: number,
  codigo: string | null,
  extras: ConstructorParameters<typeof ErroDaApi>[2] = {},
) => new ErroDaApi(status, codigo as CodigoErro | null, extras);
const gmt = (ms: number) => new Date(ms).toUTCString();
const NOTA = { nota: 3, total: 5, acertos: 3, erros: 1, emBranco: 1 };

describe('resultadoDoFinalizar (o mesmo mapeador puro: o único lugar que lê status e codigo)', () => {
  const corpo = (status: string) => ({
    id: 'x',
    status,
    nota: 3,
    total: 5,
    acertos: 3,
    erros: 1,
    emBranco: 1,
    finalizadaEm: '2026-12-08T12:00:00.000Z',
  });

  it.each([
    [
      '200 FINALIZADA',
      corpo('FINALIZADA'),
      { tipo: 'finalizada', status: 'FINALIZADA', nota: NOTA },
    ],
    ['200 EXPIRADA', corpo('EXPIRADA'), { tipo: 'finalizada', status: 'EXPIRADA', nota: NOTA }],
    [
      '200 com status desconhecido (a tentativa não está encerrada)',
      corpo('OUTRO'),
      { tipo: 'naoEncerrada' },
    ],
    [
      '409 TENTATIVA_ENCERRADA EXPIRADA (não é erro)',
      erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo: 'EXPIRADA' } }),
      { tipo: 'jaEncerrada', motivo: 'EXPIRADA' },
    ],
    [
      '409 TENTATIVA_ENCERRADA FINALIZADA (não é erro)',
      erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo: 'FINALIZADA' } }),
      { tipo: 'jaEncerrada', motivo: 'FINALIZADA' },
    ],
    [
      '409 TENTATIVA_ENCERRADA sem motivo',
      erro(409, 'TENTATIVA_ENCERRADA'),
      { tipo: 'jaEncerrada', motivo: null },
    ],
    ['409 de outro código', erro(409, 'CONFLITO'), { tipo: 'rejeitada', codigo: 'CONFLITO' }],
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
    ['401', erro(401, 'NAO_AUTENTICADO'), { tipo: 'semSessao' }],
    ['403', erro(403, 'ACESSO_NEGADO'), { tipo: 'semPermissao' }],
    ['400', erro(400, 'REQUISICAO_INVALIDA'), { tipo: 'rejeitada', codigo: 'REQUISICAO_INVALIDA' }],
    [
      '429 com Retry-After',
      erro(429, 'LIMITE_EXCEDIDO', { esperarSegundos: 7 }),
      { tipo: 'tentarDepois', segundos: 7, motivo: 'limite' },
    ],
    [
      '503 com Retry-After',
      erro(503, 'RECURSO_OCUPADO', { esperarSegundos: 5 }),
      { tipo: 'tentarDepois', segundos: 5, motivo: 'ocupado' },
    ],
    [
      '500',
      erro(500, 'ERRO_INTERNO'),
      { tipo: 'tentarDepois', segundos: null, motivo: 'servidor' },
    ],
    [
      'rede',
      new TypeError('fetch failed'),
      { tipo: 'tentarDepois', segundos: null, motivo: 'rede' },
    ],
    ['null', null, { tipo: 'tentarDepois', segundos: null, motivo: 'rede' }],
    [
      'objeto que não é a resposta',
      { qualquer: 1 },
      { tipo: 'tentarDepois', segundos: null, motivo: 'rede' },
    ],
  ])('deve mapear: %s', (_nome, entrada, esperado) => {
    expect(resultadoDoFinalizar(entrada)).toEqual(esperado);
  });

  // TROCADO DE PROPÓSITO NA 4d (D263): na 4c o mapeador descartava a nota; agora a garantia é a LISTA BRANCA: só estas cinco chaves saem.
  it('deve deixar sair SÓ nota, total, acertos, erros e emBranco (lista branca) e o status lido do corpo', () => {
    const resultado = resultadoDoFinalizar(corpo('FINALIZADA'));

    expect(Object.keys(resultado).sort()).toEqual(['nota', 'status', 'tipo']);
    if (resultado.tipo !== 'finalizada') throw new Error('esperava finalizada');
    expect(Object.keys(resultado.nota ?? {}).sort()).toEqual([
      'acertos',
      'emBranco',
      'erros',
      'nota',
      'total',
    ]);
    expect(resultado.nota).toEqual(NOTA);
  });

  it('NÃO deve deixar sair gabarito, explicacao, correta, itens nem qualquer outro campo, mesmo de um servidor hostil', () => {
    const hostil = {
      ...corpo('FINALIZADA'),
      gabarito: 'B',
      explicacao: 'porque sim',
      correta: true,
      itens: [{ numero: 1, gabarito: 'A', correta: false }],
      alternativaCerta: 'C',
      __proto__: { gabarito: 'D' },
      outro: { aninhado: 'x' },
    };

    const resultado = resultadoDoFinalizar(hostil);

    expect(resultado).toEqual({ tipo: 'finalizada', status: 'FINALIZADA', nota: NOTA });
    expect(JSON.stringify(resultado)).not.toMatch(/gabarito|explicacao|correta|itens|aninhado/);
  });

  it.each([
    ['nota ausente', { nota: undefined }],
    ['total como texto', { total: '5' }],
    ['acertos negativos', { acertos: -1 }],
    ['erros fracionários', { erros: 1.5 }],
    ['emBranco NaN', { emBranco: Number.NaN }],
    ['nota infinita', { nota: Infinity }],
  ])('deve devolver nota null (e manter o status) quando o corpo tem %s', (_nome, troca) => {
    expect(resultadoDoFinalizar({ ...corpo('EXPIRADA'), ...troca })).toEqual({
      tipo: 'finalizada',
      status: 'EXPIRADA',
      nota: null,
    });
  });

  it('NUNCA deve presumir FINALIZADA só porque veio 200: o status vem do corpo', () => {
    expect(resultadoDoFinalizar(corpo('EXPIRADA'))).toMatchObject({ status: 'EXPIRADA' });
    // TROCADO NA D267: um 200 que não diz FINALIZADA nem EXPIRADA não é presumido: a tentativa NÃO está encerrada.
    expect(resultadoDoFinalizar(corpo('EM_ANDAMENTO'))).toEqual({ tipo: 'naoEncerrada' });
    expect(resultadoDoFinalizar({ ...corpo('FINALIZADA'), status: undefined })).toEqual({
      tipo: 'tentarDepois',
      segundos: null,
      motivo: 'rede',
    });
  });

  it('deve decidir pelo codigo e nunca pela mensagem do servidor', () => {
    const enganado = erro(409, 'CONFLITO');
    Object.defineProperty(enganado, 'message', { value: 'TENTATIVA_ENCERRADA' });

    expect(resultadoDoFinalizar(enganado)).toEqual({ tipo: 'rejeitada', codigo: 'CONFLITO' });
  });
});

const sem = () => vi.advanceTimersByTimeAsync(0);

describe('finalizador', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  const sucesso = { id: 'x', status: 'FINALIZADA' };

  function montar(
    enviar: () => Promise<unknown>,
    contaAtual: () => string | null = () => 'conta-a',
  ) {
    return criarFinalizador({ contaId: 'conta-a', contaAtual, enviar });
  }

  it('deve finalizar na primeira tentativa (200)', async () => {
    const enviar = vi.fn(() => Promise.resolve(sucesso));

    const resultado = await montar(enviar).executar();

    expect(resultado).toEqual({
      tipo: 'terminou',
      motivo: 'FINALIZADA',
      nota: null,
      doFinalizar: true,
    });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it.each(['EXPIRADA', 'FINALIZADA'] as const)(
    'deve tratar o 409 TENTATIVA_ENCERRADA (%s) como "terminou", NÃO como erro',
    async (motivo) => {
      const enviar = vi.fn(() =>
        Promise.reject(erro(409, 'TENTATIVA_ENCERRADA', { detalhes: { motivo } })),
      );

      const resultado = await montar(enviar).executar();

      expect(resultado).toEqual({ tipo: 'terminou', motivo, nota: null, doFinalizar: false }); // o 409 não traz corpo
      expect(enviar).toHaveBeenCalledTimes(1); // sem reenvio
    },
  );

  it('deve reenviar com o recuo 1, 2, 4, 8 e 15 s por rede e 5xx, e então desistir (falhou)', async () => {
    const enviar = vi.fn(() => Promise.reject(new TypeError('rede')));
    const execucao = montar(enviar).executar();
    let resultado: ResultadoFinal | null = null;
    void execucao.then((r) => (resultado = r));

    await sem();
    expect(enviar).toHaveBeenCalledTimes(1);
    for (const [n, espera] of [1000, 2000, 4000, 8000, 15_000].entries()) {
      await vi.advanceTimersByTimeAsync(espera - 1);
      expect(enviar).toHaveBeenCalledTimes(n + 1); // ainda esperando
      await vi.advanceTimersByTimeAsync(1);
      expect(enviar).toHaveBeenCalledTimes(n + 2);
    }
    await execucao;

    expect(MAXIMO_DE_REENVIOS_DO_FINALIZAR).toBe(5);
    expect(resultado).toEqual({ tipo: 'falhou', motivo: 'rede' });
    expect(enviar).toHaveBeenCalledTimes(6);
  });

  it('deve esperar exatamente o Retry-After no 429 e no 503, com teto de 120 s', async () => {
    const respostas = [
      erro(429, 'LIMITE_EXCEDIDO', { esperarSegundos: 7 }),
      erro(503, 'RECURSO_OCUPADO', { esperarSegundos: 999_999 }),
    ];
    const enviar = vi.fn(() =>
      respostas.length > 0 ? Promise.reject(respostas.shift()) : Promise.resolve(sucesso),
    );
    const execucao = montar(enviar).executar();

    await sem();
    await vi.advanceTimersByTimeAsync(6999);
    expect(enviar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enviar).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(119_999);
    expect(enviar).toHaveBeenCalledTimes(2); // o teto de 120 s vale contra o valor absurdo
    await vi.advanceTimersByTimeAsync(1);

    expect(await execucao).toEqual({
      tipo: 'terminou',
      motivo: 'FINALIZADA',
      nota: null,
      doFinalizar: true,
    });
  });

  it('deve terminar depois de uma falha e um sucesso', async () => {
    let n = 0;
    const enviar = vi.fn(() =>
      ++n === 1 ? Promise.reject(erro(500, 'ERRO_INTERNO')) : Promise.resolve(sucesso),
    );
    const execucao = montar(enviar).executar();

    await sem();
    await vi.advanceTimersByTimeAsync(1000);

    expect(await execucao).toEqual({
      tipo: 'terminou',
      motivo: 'FINALIZADA',
      nota: null,
      doFinalizar: true,
    });
    expect(enviar).toHaveBeenCalledTimes(2);
  });

  it.each([
    [erro(401, 'NAO_AUTENTICADO'), 'sessao'],
    [erro(403, 'ACESSO_NEGADO'), 'permissao'],
    [erro(400, 'REQUISICAO_INVALIDA'), 'rejeitada'],
    [erro(404, 'TENTATIVA_NAO_ENCONTRADA'), 'tentativa'],
  ])('deve falhar já, sem reenvio sozinho, em %#', async (e, motivo) => {
    const enviar = vi.fn(() => Promise.reject(e));

    const resultado = await montar(enviar).executar();

    expect(resultado).toEqual({ tipo: 'falhou', motivo });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('NÃO deve enviar quando a conta da aba mudou (nada sai com a sessão de outra conta)', async () => {
    const enviar = vi.fn(() => Promise.resolve(sucesso));

    const resultado = await montar(enviar, () => 'conta-b').executar();

    expect(resultado).toEqual({ tipo: 'parado' });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('deve conferir a conta de novo antes de CADA reenvio', async () => {
    let conta: string | null = 'conta-a';
    const enviar = vi.fn(() => Promise.reject(new TypeError('rede')));
    const execucao = montar(enviar, () => conta).executar();

    await sem();
    conta = null; // a sessão acabou durante a espera
    await vi.advanceTimersByTimeAsync(1000);

    expect(await execucao).toEqual({ tipo: 'parado' });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('deve parar na hora quando é chamado parar() durante a espera', async () => {
    const enviar = vi.fn(() => Promise.reject(new TypeError('rede')));
    const finalizador = montar(enviar);
    const execucao = finalizador.executar();
    await sem();

    finalizador.parar();

    expect(await execucao).toEqual({ tipo: 'parado' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('deve rodar UMA vez só mesmo chamado várias vezes ao mesmo tempo (single-flight)', async () => {
    const enviar = vi.fn(() => Promise.resolve(sucesso));
    const finalizador = montar(enviar);

    const resultados = await Promise.all([
      finalizador.executar(),
      finalizador.executar(),
      finalizador.executar(),
    ]);

    expect(enviar).toHaveBeenCalledTimes(1);
    expect(resultados.every((r) => r.tipo === 'terminou')).toBe(true);
  });

  it('deve permitir uma nova execução depois de uma falha ("Tentar de novo")', async () => {
    let n = 0;
    const enviar = vi.fn(() =>
      ++n === 1 ? Promise.reject(erro(403, 'ACESSO_NEGADO')) : Promise.resolve(sucesso),
    );
    const finalizador = montar(enviar);

    expect((await finalizador.executar()).tipo).toBe('falhou');
    const segunda = await finalizador.executar();

    expect(segunda).toEqual({
      tipo: 'terminou',
      motivo: 'FINALIZADA',
      nota: null,
      doFinalizar: true,
    });
    expect(enviar).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe('sequência do 0:00 (nunca finalizar no escuro)', () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }),
  );
  afterEach(() => vi.useRealTimers());

  const PARADA = 1_900_000_000_000; // o "agora" verdadeiro do servidor (segundo exato)

  function montar(
    opcoes: {
      conferir?: (sinal: AbortSignal) => Promise<ConferenciaDoServidor>;
      finalizador?: Finalizador;
    } = {},
  ) {
    const chamadas: string[] = [];
    const local = { mono: 0, parede: PARADA };
    const relogioLocal: RelogioLocal = { mono: () => local.mono, parede: () => local.parede };
    const relogio = criarRelogioDoServidor({ relogio: relogioLocal });
    const envios: {
      questaoId: string;
      resolver: (valor: unknown) => void;
      recusar: (e: unknown) => void;
    }[] = [];
    const fila = criarFilaEmMemoria({
      contaId: 'conta-a',
      tentativaId: 'tentativa-1',
      contaAtual: () => 'conta-a',
      enviar: (questaoId) => {
        chamadas.push(`put:${questaoId}`);
        return new Promise((resolver, recusar) => envios.push({ questaoId, resolver, recusar }));
      },
    });
    const travar = fila.travar.bind(fila);
    fila.travar = () => {
      chamadas.push('travar');
      travar();
    };
    const finalizador: Finalizador =
      opcoes.finalizador ??
      ({
        executar: () => {
          chamadas.push('finalizar');
          return Promise.resolve<ResultadoFinal>({
            tipo: 'terminou',
            motivo: 'FINALIZADA',
            nota: null,
            doFinalizar: true,
          });
        },
        parar: () => undefined,
      } satisfies Finalizador);
    const terminou: (string | null)[] = [];
    const conferir =
      opcoes.conferir ??
      vi.fn(() => {
        chamadas.push('conferir');
        return Promise.reject(new TypeError('rede'));
      });
    const fim = criarFimDoTempo({
      relogio,
      fila,
      conferir: (sinal) => {
        chamadas.push('conferir');
        return conferir(sinal);
      },
      finalizador,
      aoTerminar: (motivo) => terminou.push(motivo),
    });
    return { fim, fila, relogio, chamadas, envios, terminou, local, conferir };
  }

  /** Uma conferência cujo restante mínimo, medido pelo modelo, é exatamente `restanteMs`. */
  const conferenciaComRestante = (
    restanteMs: number,
    status = 'EM_ANDAMENTO',
  ): ConferenciaDoServidor => {
    // restante = prazo - (D + 1000) - (t - s), com t = s: prazo = D + 1000 + restante
    const data = PARADA;
    const prazoMs = data + 1000 + restanteMs;
    return {
      tentativa: { status, prazoEm: new Date(prazoMs).toISOString() },
      amostra: criarAmostra(0, PARADA, 0, gmt(data)),
    };
  };

  it('deve nomear as constantes num só lugar: 5000, 2000 e 3000', () => {
    expect(LIMITE_PARA_RESSINCRONIZAR_MS).toBe(5000);
    expect(TEMPO_DO_GET_DO_FIM_MS).toBe(2000);
    expect(ESPERA_DOS_ENVIOS_MS).toBe(3000);
  });

  it('(a) deve usar o caminho de encerramento, e NÃO finalizar, quando o GET já mostra a tentativa encerrada', async () => {
    const { fim, chamadas, terminou } = montar({
      conferir: () => Promise.resolve(conferenciaComRestante(0, 'EXPIRADA')),
    });

    await fim.iniciar();

    expect(chamadas).toEqual(['conferir']);
    expect(terminou).toEqual(['EXPIRADA']);
    expect(fim.estado().fase).toBe('terminou');
  });

  it.each(['FINALIZADA', 'EXPIRADA'])(
    '(a) deve repassar o motivo %s do servidor',
    async (status) => {
      const { fim, terminou } = montar({
        conferir: () => Promise.resolve(conferenciaComRestante(0, status)),
      });

      await fim.iniciar();

      expect(terminou).toEqual([status]);
    },
  );

  it('(b) deve ressincronizar e SEGUIR contando, sem travar e sem finalizar, quando sobram 5001 ms', async () => {
    const { fim, fila, relogio, chamadas, terminou } = montar({
      conferir: () => Promise.resolve(conferenciaComRestante(5001)),
    });

    await fim.iniciar();

    expect(chamadas).toEqual(['conferir']); // nem travou, nem finalizou
    expect(fila.travada()).toBe(false);
    expect(fim.estado()).toMatchObject({ fase: 'contando', ajustes: 1 });
    expect(relogio.amostras()).toHaveLength(1); // a janela passou a ter SÓ a amostra do GET
    expect(terminou).toEqual([]);
  });

  it('(b) deve poder repetir a sequência no novo 0:00 depois de ressincronizar', async () => {
    let n = 0;
    const { fim, chamadas } = montar({
      conferir: () => Promise.resolve(conferenciaComRestante(++n === 1 ? 9000 : 0)),
    });

    await fim.iniciar(); // ressincroniza
    await fim.iniciar(); // o novo 0:00: agora finaliza

    expect(chamadas).toEqual(['conferir', 'conferir', 'travar', 'finalizar']);
    expect(fim.estado().fase).toBe('terminou');
  });

  it('(b) deve finalizar quando sobram exatamente 5000 ms (o limite não ressincroniza)', async () => {
    const { fim, chamadas } = montar({
      conferir: () => Promise.resolve(conferenciaComRestante(5000)),
    });

    await fim.iniciar();

    expect(chamadas).toEqual(['conferir', 'travar', 'finalizar']);
  });

  it('(c) deve conferir, travar, enviar os pendentes e finalizar UMA vez, nesta ordem', async () => {
    const { fim, fila, chamadas, envios, terminou } = montar({
      conferir: () => Promise.resolve(conferenciaComRestante(300)),
    });
    fila.registrar('q1', 'A'); // um PUT já em voo
    chamadas.length = 0;

    const execucao = fim.iniciar();
    await sem();
    expect(chamadas).toEqual(['conferir', 'travar']); // ainda esperando o envio pendente
    expect(fim.estado().fase).toBe('enviando');
    envios[0]?.resolver({ questaoId: 'q1', alternativa: 'A', tempoGastoMs: null });
    await execucao;

    expect(chamadas).toEqual(['conferir', 'travar', 'finalizar']);
    expect(chamadas.filter((c) => c === 'finalizar')).toHaveLength(1);
    expect(terminou).toEqual(['FINALIZADA']);
    expect(fila.travada()).toBe(true);
  });

  it('(c) deve enviar já o que estava com erro quando trava (como um "Tentar agora")', async () => {
    const { fim, fila, chamadas, envios } = montar({
      conferir: () => Promise.resolve(conferenciaComRestante(100)),
    });
    fila.registrar('q1', 'A');
    envios[0]?.recusar(new TypeError('rede')); // fica com erro, com reenvio agendado
    await sem();
    chamadas.length = 0;

    const execucao = fim.iniciar();
    await sem();

    expect(chamadas).toContain('put:q1'); // reenviou na hora, sem esperar o recuo
    envios[1]?.resolver({ questaoId: 'q1', alternativa: 'A', tempoGastoMs: null });
    await execucao;
    expect(chamadas.at(-1)).toBe('finalizar');
  });

  it('(d) deve travar e finalizar quando o GET dá erro de rede', async () => {
    const { fim, chamadas } = montar({ conferir: () => Promise.reject(new TypeError('rede')) });

    await fim.iniciar();

    expect(chamadas).toEqual(['conferir', 'travar', 'finalizar']);
  });

  it('(d) deve abortar o GET aos 2 s e seguir para travar e finalizar', async () => {
    const { fim, chamadas } = montar({
      conferir: (sinal) =>
        new Promise((_, recusar) =>
          sinal.addEventListener('abort', () => recusar(new DOMException('x', 'AbortError'))),
        ),
    });

    const execucao = fim.iniciar();
    await vi.advanceTimersByTimeAsync(TEMPO_DO_GET_DO_FIM_MS - 1);
    expect(chamadas).toEqual(['conferir']); // ainda esperando o GET
    await vi.advanceTimersByTimeAsync(1);
    await execucao;

    expect(chamadas).toEqual(['conferir', 'travar', 'finalizar']);
  });

  it('(d) deve seguir para travar e finalizar quando o GET vem sem Date (não dá para provar que sobra tempo)', async () => {
    const { fim, chamadas } = montar({
      conferir: () => Promise.resolve({ ...conferenciaComRestante(60_000), amostra: null }),
    });

    await fim.iniciar();

    expect(chamadas).toEqual(['conferir', 'travar', 'finalizar']);
  });

  /** Uma conferência SEM `Date`, só com o `tempoRestanteSegundos` (limite B, D262); com `data`, a amostra também leva o Date. */
  const conferenciaComB = (
    segundos: number,
    data: number | null = null,
  ): ConferenciaDoServidor => ({
    tentativa: { status: 'EM_ANDAMENTO', prazoEm: new Date(PARADA + 600_000).toISOString() },
    amostra: criarAmostra(0, PARADA, 0, data === null ? null : gmt(data), {
      tentativaId: 'tentativa-1',
      tempoRestanteSegundos: segundos,
    }),
  });

  it('(B) deve decidir pelo tempoRestanteSegundos quando o GET vem SEM Date: 6 s ressincroniza, 5 s finaliza', async () => {
    const seis = montar({ conferir: () => Promise.resolve(conferenciaComB(6)) });
    await seis.fim.iniciar();
    expect(seis.chamadas).toEqual(['conferir']); // sobram 6000 ms > 5000: ressincroniza e segue contando
    expect(seis.fim.estado()).toMatchObject({ fase: 'contando', ajustes: 1 });
    expect(seis.relogio.amostras()).toHaveLength(1);

    const cinco = montar({ conferir: () => Promise.resolve(conferenciaComB(5)) });
    await cinco.fim.iniciar();
    expect(cinco.chamadas).toEqual(['conferir', 'travar', 'finalizar']); // 5000 ms: o limite não ressincroniza
  });

  it('(B) deve usar o MENOR entre o Date e o tempoRestanteSegundos na conferência', async () => {
    // O prazo e o Date dizem ~600 s, mas o servidor informa 3 s: vale o menor e finaliza.
    const { fim, chamadas } = montar({
      conferir: () => Promise.resolve(conferenciaComB(3, PARADA)),
    });

    await fim.iniciar();

    expect(chamadas).toEqual(['conferir', 'travar', 'finalizar']);
  });

  it('(B) deve tratar como falha (travar e finalizar) só quando não há NEM Date NEM tempoRestanteSegundos', async () => {
    const { fim, chamadas } = montar({
      conferir: () => Promise.resolve({ ...conferenciaComB(60), amostra: null }),
    });

    await fim.iniciar();

    expect(chamadas).toEqual(['conferir', 'travar', 'finalizar']);
  });

  it('(botão) finalizarAgora deve travar, esperar os envios e finalizar UMA vez, SEM conferir o tempo', async () => {
    const { fim, chamadas, terminou } = montar();

    await fim.finalizarAgora();

    expect(chamadas).toEqual(['travar', 'finalizar']); // sem 'conferir': o aluno decidiu
    expect(fim.estado()).toMatchObject({ fase: 'terminou', origem: 'aluno' });
    expect(terminou).toEqual(['FINALIZADA']);
  });

  it('(botão) finalizarAgora deve esperar os envios pendentes ANTES de finalizar', async () => {
    const { fim, fila, chamadas, envios } = montar();
    fila.registrar('q1', 'A');

    const execucao = fim.finalizarAgora();
    await vi.advanceTimersByTimeAsync(0);
    expect(chamadas).toEqual(['put:q1', 'travar']); // o finalizar ainda espera o envio
    envios[0]?.resolver({ questaoId: 'q1', alternativa: 'A' });
    await execucao;

    expect(chamadas).toEqual(['put:q1', 'travar', 'finalizar']);
  });

  it('(botão) finalizarAgora não deve fazer nada enquanto o 0:00 confere (a mesma máquina)', async () => {
    const { fim, chamadas } = montar({
      conferir: () => new Promise(() => undefined), // o 0:00 fica conferindo
    });

    void fim.iniciar();
    void fim.finalizarAgora(); // devolve a MESMA execução do 0:00 (single-flight)
    await vi.advanceTimersByTimeAsync(0);

    expect(chamadas).toEqual(['conferir']);
    expect(fim.estado().fase).toBe('conferindo');
  });

  it('(botão) finalizarAgora duplo deve chamar o finalizar UMA vez', async () => {
    const { fim, chamadas } = montar();

    await Promise.all([fim.finalizarAgora(), fim.finalizarAgora()]);

    expect(chamadas.filter((c) => c === 'finalizar')).toHaveLength(1);
  });

  it('(botão) finalizarAgora NÃO deve enviar nada depois que a conta da aba mudou', async () => {
    let conta: string | null = 'conta-a';
    const finalizador = criarFinalizador({
      contaId: 'conta-a',
      contaAtual: () => conta,
      enviar: () => Promise.resolve({ id: 'x', status: 'FINALIZADA' }),
    });
    const { fim, terminou } = montar({ finalizador });
    conta = 'conta-b'; // outro aluno entrou neste navegador

    await fim.finalizarAgora();

    expect(terminou).toEqual([]);
    expect(fim.estado().fase).not.toBe('terminou');
  });

  it('(botão) a falha do finalizar pelo botão deve virar "falhou" e o "Tentar de novo" finalizar de novo', async () => {
    let n = 0;
    const finalizador: Finalizador = {
      executar: () =>
        Promise.resolve<ResultadoFinal>(
          ++n === 1
            ? { tipo: 'falhou', motivo: 'rede' }
            : { tipo: 'terminou', motivo: 'FINALIZADA', nota: null, doFinalizar: true },
        ),
      parar: () => undefined,
    };
    const { fim } = montar({ finalizador });

    await fim.finalizarAgora();
    expect(fim.estado()).toMatchObject({ fase: 'falhou', motivoDaFalha: 'rede' });
    await fim.tentarDeNovo();

    expect(fim.estado().fase).toBe('terminou');
  });

  it('(f) deve mostrar a falha e permitir "Tentar de novo" (finalizar de novo, e só ele)', async () => {
    let n = 0;
    const finalizador: Finalizador = {
      executar: () => {
        n += 1;
        return Promise.resolve<ResultadoFinal>(
          n === 1
            ? { tipo: 'falhou', motivo: 'rede' }
            : { tipo: 'terminou', motivo: 'EXPIRADA', nota: null, doFinalizar: true },
        );
      },
      parar: () => undefined,
    };
    const { fim, chamadas, terminou } = montar({
      finalizador,
      conferir: () => Promise.reject(new TypeError('x')),
    });

    await fim.iniciar();
    expect(fim.estado()).toMatchObject({ fase: 'falhou', motivoDaFalha: 'rede' });
    await fim.tentarDeNovo();

    expect(fim.estado().fase).toBe('terminou');
    expect(terminou).toEqual(['EXPIRADA']);
    expect(chamadas.filter((c) => c === 'conferir')).toHaveLength(1); // não conferiu de novo
    expect(chamadas.filter((c) => c === 'travar')).toHaveLength(1);
    await fim.iniciar(); // depois de terminar, nada mais roda
    expect(n).toBe(2);
  });

  it('(g) não deve notificar nem mudar nada quando o finalizador PARA (a conta mudou)', async () => {
    const finalizador: Finalizador = {
      executar: () => Promise.resolve<ResultadoFinal>({ tipo: 'parado' }),
      parar: () => undefined,
    };
    const { fim, terminou } = montar({
      finalizador,
      conferir: () => Promise.reject(new TypeError('x')),
    });

    await fim.iniciar();

    expect(terminou).toEqual([]);
    expect(fim.estado().fase).toBe('enviando');
  });

  it('(g) não deve fazer nada depois de parar() (a tela saiu ou a sessão acabou)', async () => {
    const { fim, chamadas } = montar({ conferir: () => Promise.reject(new TypeError('x')) });
    fim.parar();

    await fim.iniciar();

    expect(chamadas).toEqual([]);
  });

  it('(h) deve rodar UMA execução só mesmo com várias chamadas ao mesmo tempo (tique e visibilitychange)', async () => {
    const { fim, chamadas } = montar({ conferir: () => Promise.reject(new TypeError('x')) });

    await Promise.all([fim.iniciar(), fim.iniciar(), fim.iniciar()]);
    await fim.iniciar();

    expect(chamadas.filter((c) => c === 'conferir')).toHaveLength(1);
    expect(chamadas.filter((c) => c === 'finalizar')).toHaveLength(1);
  });

  it('(i) deve limitar a espera dos envios a 3 s: um PUT que nunca responde não trava o finalizar', async () => {
    const { fim, fila, chamadas } = montar({
      conferir: () => Promise.resolve(conferenciaComRestante(0)),
    });
    fila.registrar('q1', 'A'); // o servidor nunca responde
    chamadas.length = 0;

    const execucao = fim.iniciar();
    await vi.advanceTimersByTimeAsync(ESPERA_DOS_ENVIOS_MS - 1);
    expect(chamadas).not.toContain('finalizar'); // 2999 ms: ainda esperando
    await vi.advanceTimersByTimeAsync(1);
    await execucao;

    expect(chamadas.at(-1)).toBe('finalizar'); // 3000 ms: finaliza mesmo assim
  });

  it('deve encerrar sem conferir quando a fila já foi encerrada por um 409 ou pelo GET do mount', async () => {
    const { fim, fila, chamadas, terminou } = montar();
    fila.encerrar('EXPIRADA');

    await fim.iniciar();

    expect(chamadas).toEqual([]);
    expect(terminou).toEqual(['EXPIRADA']);
  });

  it('deve ter o aguardarEnvios resolvendo na hora quando nada aguarda e ao esgotar o limite', async () => {
    const { fila, envios } = montar();
    await fila.aguardarEnvios(3000); // nada pendente: resolve já

    fila.registrar('q1', 'A');
    let resolvido = false;
    void fila.aguardarEnvios(3000).then(() => (resolvido = true));
    await vi.advanceTimersByTimeAsync(2999);
    expect(resolvido).toBe(false);
    envios[0]?.resolver({ questaoId: 'q1', alternativa: 'A', tempoGastoMs: null });
    await sem();
    expect(resolvido).toBe(true); // resolveu assim que o envio foi confirmado, antes do limite
  });

  it('deve travar a entrada, sem marcar nada como "não contada" e sem destravar', async () => {
    const { fila, envios } = montar();
    fila.registrar('q1', 'A');
    envios[0]?.recusar(new TypeError('rede'));
    await sem();

    fila.travar();
    fila.registrar('q2', 'B'); // ignorado

    expect(fila.travada()).toBe(true);
    expect(fila.estadoDe('q2').estado).toBe('vazia');
    expect(fila.estadoDe('q1').estado).not.toBe('naoContada'); // só o servidor diz isso (409 ou GET)
    expect(fila.encerramento()).toBeNull();
  });
});
