import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  criarArmazenamentoDaFila,
  criarArmazenamentoDaFilaEmMemoria,
  type ArmazenamentoDaFila,
  type RegistroDaFila,
  type RegistroDeMarcas,
} from '../fila/armazenamentoDaFila';
import { criarFilaPersistente, INTERVALO_MINIMO_DA_RODADA_MS } from '../fila/filaPersistente';
import { gravarTodosOsLotes } from '../fila/lotesEmAberto';
import { abrirBanco } from '../sessao/armazenamento';

// O resto da fila offline (fatia 5c): reenvio por evento, `naoContada` no disco, saída da tela final e os métodos de limpeza do
// armazenamento. Dados FICTÍCIOS.

const CONTA = 'conta-a';
const OUTRA = 'conta-b';
const TENTATIVA = 'tentativa-1';
const AGORA = 1_000_000;
const PRAZO = AGORA + 60_000;
const VALE = PRAZO + 600_000;

const registro = (
  conta: string,
  tentativa: string,
  questao: string,
  alternativa: string | null,
  extra: Partial<RegistroDaFila> = {},
): RegistroDaFila => ({
  contaId: conta,
  tentativaId: tentativa,
  questaoId: questao,
  alternativa,
  sequencia: 1,
  estado: 'pendente',
  atualizadoEm: AGORA,
  validaAte: VALE,
  ...extra,
});
const marcas = (conta: string, tentativa: string, ...ids: string[]): RegistroDeMarcas => ({
  contaId: conta,
  tentativaId: tentativa,
  questaoIds: ids,
  atualizadoEm: AGORA,
  validaAte: VALE,
});

async function girar(rodadas = 30) {
  for (let n = 0; n < rodadas; n++) await new Promise<void>((resolver) => setImmediate(resolver));
}
const passar = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await girar();
};

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

interface Envio {
  questaoId: string;
  alternativa: string | null;
  resolver: () => void;
  recusar: (erro: unknown) => void;
}

function montar(
  opcoes: {
    banco?: ReturnType<typeof abrirBanco>;
    armazenamento?: ArmazenamentoDaFila;
    conta?: { atual: string | null };
    relogio?: { t: number };
  } = {},
) {
  const banco = opcoes.banco ?? abrirBanco();
  const armazenamento = opcoes.armazenamento ?? criarArmazenamentoDaFila(banco);
  const conta = opcoes.conta ?? { atual: CONTA };
  const relogio = opcoes.relogio ?? { t: AGORA };
  const envios: Envio[] = [];
  const fila = criarFilaPersistente({
    contaId: CONTA,
    tentativaId: TENTATIVA,
    contaAtual: () => conta.atual,
    enviar: (questaoId, alternativa) =>
      new Promise((resolver, recusar) => {
        envios.push({
          questaoId,
          alternativa,
          resolver: () => resolver({ questaoId, alternativa, tempoGastoMs: null }),
          recusar,
        });
      }),
    armazenamento,
    prazoEm: () => PRAZO,
    agora: () => relogio.t,
  });
  return { fila, envios, armazenamento, banco, conta, relogio };
}

async function doDisco(arm: ArmazenamentoDaFila, conta = CONTA, tentativa = TENTATIVA) {
  return arm.carregar(conta, tentativa, AGORA);
}

describe('reenvio por evento: online e visibilitychange (D272)', () => {
  it('deve UMA rodada por evento mandar enviar já o que esperava o recuo, depois de retomar', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    m.fila.registrar('q1', 'A');
    await passar(50);
    m.envios[0]?.recusar(new TypeError('rede')); // falhou: fica com erro, reenvio só daqui a 1 s
    await girar();
    m.fila.retomar();
    expect(m.fila.estadoDe('q1').estado).toBe('erro');
    expect(m.envios).toHaveLength(1);

    expect(m.fila.rodadaPorEvento()).toBe(true);
    await girar();

    expect(m.envios).toHaveLength(2); // saiu na hora, sem esperar o recuo
  });

  it('NÃO deve mandar nada antes do retomar (o GET ainda não confirmou que a tentativa segue aberta)', async () => {
    const banco = abrirBanco();
    const arm = criarArmazenamentoDaFila(banco);
    await arm.gravarLote([{ tipo: 'gravar', registro: registro(CONTA, TENTATIVA, 'q1', 'A') }]);
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();

    expect(m.fila.rodadaPorEvento()).toBe(false);
    await girar();

    expect(m.envios).toHaveLength(0);
    m.fila.retomar();
    await girar();
    expect(m.envios).toHaveLength(1);
  });

  it('deve uma RAJADA de eventos em menos de 1 s gerar UMA rodada só, e liberar a próxima depois do intervalo', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    m.fila.retomar();
    expect(INTERVALO_MINIMO_DA_RODADA_MS).toBe(1000);

    const rodadas: boolean[] = [];
    for (let n = 0; n < 5; n++) {
      rodadas.push(m.fila.rodadaPorEvento());
      m.relogio.t += 100;
    }
    expect(rodadas).toEqual([true, false, false, false, false]);

    m.relogio.t += 1000;
    expect(m.fila.rodadaPorEvento()).toBe(true);
  });

  it('NÃO deve haver rodada com a fila encerrada (nem consumir o intervalo)', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    m.fila.registrar('q1', 'A');
    await passar(50);
    m.envios[0]?.recusar(new TypeError('rede'));
    await girar();
    m.fila.retomar();
    m.fila.encerrar('EXPIRADA');

    expect(m.fila.rodadaPorEvento()).toBe(false);
    await girar();

    expect(m.envios).toHaveLength(1);
  });

  it('NÃO deve mandar nada com a sessão de outra conta (a conta é conferida em cada envio)', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    m.fila.registrar('q1', 'A');
    await passar(50);
    m.envios[0]?.recusar(new TypeError('rede'));
    await girar();
    m.fila.retomar();
    m.conta.atual = OUTRA; // outro aluno entrou neste navegador

    m.fila.rodadaPorEvento();
    await girar();

    expect(m.envios).toHaveLength(1);
    expect(m.fila.pendentes()).toEqual([]); // a memória foi esvaziada (D257)
  });

  it('deve o `offline` SÓ informar (não para nada) e o `online` desligar a dica', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    m.fila.registrar('q1', 'A');
    await passar(50);
    const avisos: boolean[] = [];
    m.fila.ouvirEstadoDoDisco(() => avisos.push(m.fila.semRede()));

    m.fila.informarRede(false);
    expect(m.fila.semRede()).toBe(true);
    expect(m.fila.estadoDe('q1').estado).toBe('enviando'); // nada parou
    expect(m.envios).toHaveLength(1);
    m.envios[0]?.resolver(); // o PUT em voo ainda pode chegar
    await girar();
    expect(m.fila.estadoDe('q1').estado).toBe('salva');
    m.fila.informarRede(true);

    expect(avisos).toEqual([true, false]);
    expect(m.fila.semRede()).toBe(false);
  });
});

describe('naoContada no disco (D273)', () => {
  it('deve gravar `naoContada` no disco ao encerrar, e o que chega depois apagar o registro', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    await girar();
    m.fila.registrar('q1', 'A');
    m.fila.registrar('q2', 'B');
    await passar(50);

    m.fila.encerrar('EXPIRADA');
    await girar();

    let carga = await doDisco(m.armazenamento);
    expect(carga.pendentes).toEqual([]);
    expect(carga.naoContadas.map((r) => [r.questaoId, r.alternativa]).sort()).toEqual([
      ['q1', 'A'],
      ['q2', 'B'],
    ]);
    m.envios[0]?.resolver(); // o PUT que estava a caminho chegou a tempo: vale, e o registro some
    await girar();
    await passar(50);
    carga = await doDisco(m.armazenamento);
    expect(carga.naoContadas.map((r) => r.questaoId)).toEqual(['q2']);
  });

  it('deve RECARREGAR depois de encerrar e manter a lista: o GET mostra encerrada e os números vão para a mensagem', async () => {
    const banco = abrirBanco();
    const primeira = montar({ banco });
    await primeira.fila.carregarDoDisco();
    primeira.fila.registrar('q1', 'A');
    primeira.fila.registrar('q3', null);
    await passar(50);
    primeira.fila.encerrar('FINALIZADA'); // entre o 200 do finalizar e a leitura da tela
    await girar();
    primeira.fila.descarregar(); // a página recarregou

    const segunda = montar({ banco });
    await segunda.fila.carregarDoDisco();
    expect(segunda.fila.carregadasDoDisco()).toBe(0); // nenhuma é `pendente`
    await segunda.fila.descartarEncerrada(['q1', 'q2', 'q3']);

    expect(segunda.fila.numerosDescartados()).toEqual([1, 3]);
    expect(segunda.fila.descartadasNoCarregamento()).toBe(2);
    expect(await doDisco(segunda.armazenamento)).toEqual({
      pendentes: [],
      naoContadas: [],
      marcas: [],
    });
  });

  it('deve apagar a fila e as marcas da tentativa ao SAIR da tela final, sem mexer nas outras', async () => {
    const banco = abrirBanco();
    const arm = criarArmazenamentoDaFila(banco);
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro(CONTA, 'tentativa-2', 'q1', 'C') },
      { tipo: 'gravar', registro: registro(OUTRA, TENTATIVA, 'q1', 'D') },
    ]);
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();
    m.fila.registrar('q1', 'A');
    m.fila.gravarMarcas(['q1']);
    await passar(50);
    m.fila.encerrar('EXPIRADA');
    await girar();

    await m.fila.limparAoSairDaTelaFinal();

    expect(await doDisco(arm)).toEqual({ pendentes: [], naoContadas: [], marcas: [] });
    expect((await doDisco(arm, CONTA, 'tentativa-2')).pendentes).toHaveLength(1); // outra tentativa, intacta
    expect((await doDisco(arm, OUTRA, TENTATIVA)).pendentes).toHaveLength(1); // outra conta, intacta
  });

  it('deve a validade apagar o `naoContada` vencido na leitura', async () => {
    const banco = abrirBanco();
    const arm = criarArmazenamentoDaFila(banco);
    await arm.gravarLote([
      {
        tipo: 'gravar',
        registro: registro(CONTA, TENTATIVA, 'q1', 'A', {
          estado: 'naoContada',
          validaAte: AGORA - 1,
        }),
      },
    ]);

    expect(await doDisco(arm)).toEqual({ pendentes: [], naoContadas: [], marcas: [] });
  });
});

describe.each([
  ['IndexedDB', () => criarArmazenamentoDaFila(abrirBanco())],
  ['memória', () => criarArmazenamentoDaFilaEmMemoria()],
] as const)('limpezas do armazenamento (%s)', (_nome, criar) => {
  let arm: ArmazenamentoDaFila;
  beforeEach(() => {
    arm = criar();
  });

  async function semear() {
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro(CONTA, 't1', 'q1', 'A') },
      { tipo: 'gravar', registro: registro(CONTA, 't1', 'q2', null) },
      { tipo: 'gravar', registro: registro(CONTA, 't2', 'q1', 'B') },
      { tipo: 'gravar', registro: registro(CONTA, 't2', 'q2', 'C', { estado: 'naoContada' }) },
      { tipo: 'gravar', registro: registro(OUTRA, 't1', 'q1', 'D') },
      { tipo: 'gravarMarcas', registro: marcas(CONTA, 't1', 'q1') },
      { tipo: 'gravarMarcas', registro: marcas(OUTRA, 't1', 'q1') },
    ]);
  }

  it('deve contar SÓ as `pendente` da conta, de todas as tentativas (nem `naoContada`, nem de outra conta)', async () => {
    await semear();

    expect(await arm.contarPendentesDaConta(CONTA)).toBe(3);
    expect(await arm.contarPendentesDaConta(OUTRA)).toBe(1);
    expect(await arm.contarPendentesDaConta('ninguem')).toBe(0);
  });

  it('deve apagar a conta INTEIRA (todas as tentativas, fila e marcas) e só ela', async () => {
    await semear();

    await arm.apagarDaConta(CONTA);

    expect(await arm.contarPendentesDaConta(CONTA)).toBe(0);
    for (const tentativa of ['t1', 't2'])
      expect(await arm.carregar(CONTA, tentativa, AGORA)).toEqual({
        pendentes: [],
        naoContadas: [],
        marcas: [],
      });
    expect((await arm.carregar(OUTRA, 't1', AGORA)).pendentes).toHaveLength(1);
    expect((await arm.carregar(OUTRA, 't1', AGORA)).marcas).toEqual(['q1']);
  });

  it('deve apagar as OUTRAS contas (fila e marcas) e deixar a conta dada', async () => {
    await semear();

    await arm.apagarDeOutrasContas(CONTA);

    expect(await arm.contarPendentesDaConta(OUTRA)).toBe(0);
    expect((await arm.carregar(OUTRA, 't1', AGORA)).marcas).toEqual([]);
    expect(await arm.contarPendentesDaConta(CONTA)).toBe(3);
    expect((await arm.carregar(CONTA, 't1', AGORA)).marcas).toEqual(['q1']);
  });

  it('deve, na abertura COM sessão, apagar o vencido e o de conta diferente', async () => {
    await semear();
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro(CONTA, 't3', 'q1', 'E', { validaAte: AGORA - 1 }) },
    ]);

    await arm.limparNaAbertura(AGORA, CONTA);

    expect(await arm.contarPendentesDaConta(CONTA)).toBe(3); // o vencido saiu, o resto ficou
    expect(await arm.contarPendentesDaConta(OUTRA)).toBe(0); // a conta diferente saiu
    expect((await arm.carregar(OUTRA, 't1', AGORA)).marcas).toEqual([]);
  });

  it('deve, na abertura SEM sessão (login), apagar SÓ o vencido', async () => {
    await semear();
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro(CONTA, 't3', 'q1', 'E', { validaAte: AGORA - 1 }) },
      { tipo: 'gravar', registro: registro(OUTRA, 't9', 'q1', 'E', { validaAte: AGORA - 5 }) },
    ]);

    await arm.limparNaAbertura(AGORA, null);

    expect(await arm.contarPendentesDaConta(CONTA)).toBe(3);
    expect(await arm.contarPendentesDaConta(OUTRA)).toBe(1); // a conta diferente NÃO sai sem sessão: só o vencido
    expect((await arm.carregar(CONTA, 't3', AGORA)).pendentes).toEqual([]);
  });
});

describe('gravar todos os lotes antes de contar (D274)', () => {
  it('deve gravar já o lote em memória de TODA fila aberta, e deixar de gravar a que saiu de cena', async () => {
    const banco = abrirBanco();
    const m = montar({ banco });
    await m.fila.carregarDoDisco();
    m.fila.registrar('q1', 'A'); // o lote espera os 50 ms

    expect(await m.armazenamento.contarPendentesDaConta(CONTA)).toBe(0);
    await gravarTodosOsLotes();
    expect(await m.armazenamento.contarPendentesDaConta(CONTA)).toBe(1);

    m.fila.descarregar();
    m.fila.registrar('q2', 'B'); // a fila já saiu de cena: nada é gravado por ela
    await gravarTodosOsLotes();
    expect(await m.armazenamento.contarPendentesDaConta(CONTA)).toBe(1);
  });
});
