import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  criarArmazenamentoDaFila,
  type ArmazenamentoDaFila,
  type RegistroDaFila,
} from '../fila/armazenamentoDaFila';
import { criarFilaPersistente } from '../fila/filaPersistente';
import { criarPersistencia, MARGEM_DE_VALIDADE_MS } from '../fila/persistenciaDaFila';
import { abrirBanco } from '../sessao/armazenamento';

// A fila persistente (fatia 5a, D268, D269 e D271) no nível do módulo, com relógio falso e IndexedDB falso. Dados FICTÍCIOS.

const CONTA = 'conta-a';
const TENTATIVA = 'tentativa-1';
const AGORA = 1_000_000;
const PRAZO = AGORA + 60_000;

const registro = (
  questaoId: string,
  alternativa: string | null,
  sequencia: number,
  extra: Partial<RegistroDaFila> = {},
): RegistroDaFila => ({
  contaId: CONTA,
  tentativaId: TENTATIVA,
  questaoId,
  alternativa,
  sequencia,
  estado: 'pendente',
  atualizadoEm: AGORA,
  validaAte: PRAZO + MARGEM_DE_VALIDADE_MS,
  ...extra,
});

/** Gira o `setImmediate` REAL (o fake-indexeddb anda por ele) sem mover os temporizadores falsos. */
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
    armazenamento?: ArmazenamentoDaFila;
    prazoEm?: () => number | null;
    conta?: { atual: string | null };
    banco?: ReturnType<typeof abrirBanco>;
  } = {},
) {
  const banco = opcoes.banco ?? abrirBanco();
  const armazenamento = opcoes.armazenamento ?? criarArmazenamentoDaFila(banco);
  const conta = opcoes.conta ?? { atual: CONTA };
  const envios: Envio[] = [];
  const ordem: string[] = [];
  const fila = criarFilaPersistente({
    contaId: CONTA,
    tentativaId: TENTATIVA,
    contaAtual: () => conta.atual,
    enviar: (questaoId, alternativa) => {
      ordem.push(`put:${questaoId}:${String(alternativa)}`);
      return new Promise((resolver, recusar) => {
        envios.push({
          questaoId,
          alternativa,
          resolver: () => resolver({ questaoId, alternativa, tempoGastoMs: null }),
          recusar,
        });
      });
    },
    armazenamento,
    prazoEm: opcoes.prazoEm ?? (() => PRAZO),
    agora: () => AGORA,
  });
  return { fila, envios, ordem, armazenamento, banco, conta };
}

/** O armazenamento do teste, que registra a ordem dos eventos e deixa o teste mexer em cada operação. */
function armazenamentoEspiao(base: ArmazenamentoDaFila, ordem: string[]) {
  const espiao = {
    ...base,
    gravarLote: vi.fn(async (operacoes: Parameters<ArmazenamentoDaFila['gravarLote']>[0]) => {
      ordem.push('gravar');
      await base.gravarLote(operacoes);
    }),
  };
  return espiao satisfies ArmazenamentoDaFila;
}

async function doDisco(arm: ArmazenamentoDaFila) {
  return (await arm.carregar(CONTA, TENTATIVA, AGORA)).pendentes;
}

describe('escrita antes do envio (write-ahead, D269)', () => {
  it('deve GRAVAR antes de enviar o PUT', async () => {
    const ordem: string[] = [];
    const banco = abrirBanco();
    const base = criarArmazenamentoDaFila(banco);
    const m = montar({ armazenamento: armazenamentoEspiao(base, ordem), banco });
    m.ordem.push = (...itens) => ordem.push(...itens);
    await m.fila.carregarDoDisco();
    await girar();

    m.fila.registrar('q1', 'A');
    expect(ordem).toEqual([]); // a memória já mudou, mas nada saiu ainda (o lote espera ~50 ms)
    expect(m.fila.estadoDe('q1')).toMatchObject({ estado: 'enviando', escolha: 'A' });
    await passar(50);

    expect(ordem).toEqual(['gravar', 'put:q1:A']);
    expect(await doDisco(base)).toEqual([registro('q1', 'A', 1)]);
  });

  it('deve agrupar as gravações num único lote (no máximo uma transação por ~50 ms)', async () => {
    const ordem: string[] = [];
    const banco = abrirBanco();
    const espiao = armazenamentoEspiao(criarArmazenamentoDaFila(banco), ordem);
    const m = montar({ armazenamento: espiao, banco });
    await m.fila.carregarDoDisco();
    await girar();

    m.fila.registrar('q1', 'A');
    m.fila.registrar('q2', 'B');
    m.fila.registrar('q3', null);
    await passar(49);
    expect(espiao.gravarLote).not.toHaveBeenCalled();
    await passar(1);

    expect(espiao.gravarLote).toHaveBeenCalledTimes(1);
    expect(espiao.gravarLote.mock.calls[0]?.[0]).toHaveLength(3);
  });

  it('deve mandar o PUT SÓ depois do limite de 1000 ms quando a gravação PENDURA, e ligar o aviso', async () => {
    const base = criarArmazenamentoDaFila(abrirBanco());
    const pendurado: ArmazenamentoDaFila = {
      ...base,
      gravarLote: () => new Promise(() => undefined), // o IndexedDB nunca responde
    };
    const m = montar({ armazenamento: pendurado });
    await m.fila.carregarDoDisco();
    await girar();

    m.fila.registrar('q1', 'A');
    await passar(999);
    expect(m.envios).toHaveLength(0);
    expect(m.fila.estadoDoDisco().falhou).toBe(false);
    await passar(1);

    expect(m.envios).toHaveLength(1); // o PUT saiu assim mesmo
    expect(m.fila.estadoDoDisco().falhou).toBe(true); // e o aviso ligou
  });

  it.each([
    ['um erro qualquer', new Error('disco com defeito')],
    ['cota cheia', new DOMException('cheio', 'QuotaExceededError')],
    ['SecurityError', new DOMException('negado', 'SecurityError')],
  ])(
    'deve mandar o PUT e ligar o aviso quando a gravação LANÇA (%s), e nunca mais tentar gravar',
    async (_nome, erro) => {
      const base = criarArmazenamentoDaFila(abrirBanco());
      const lancando = {
        ...base,
        gravarLote: vi.fn(() => Promise.reject(erro)),
      } satisfies ArmazenamentoDaFila;
      const m = montar({ armazenamento: lancando });
      await m.fila.carregarDoDisco();
      await girar();

      m.fila.registrar('q1', 'A');
      await passar(50);
      expect(m.envios).toHaveLength(1);
      expect(m.fila.estadoDoDisco().falhou).toBe(true);
      m.envios[0]?.resolver();
      await girar();
      m.fila.registrar('q2', 'B');
      await passar(2000);

      expect(lancando.gravarLote).toHaveBeenCalledTimes(1); // só memória daí em diante
      expect(m.envios).toHaveLength(2); // e o envio online segue igual
    },
  );

  it('deve só memória (e aviso) quando o prazo da tentativa ainda é desconhecido, sem bloquear o envio', async () => {
    const m = montar({ prazoEm: () => null });
    await m.fila.carregarDoDisco();
    await girar();

    m.fila.registrar('q1', 'A');
    await girar();

    expect(m.fila.estadoDoDisco().falhou).toBe(true);
    expect(m.envios).toHaveLength(1);
    expect(await doDisco(m.armazenamento)).toEqual([]);
  });

  it('deve gravar já (pagehide e visibilitychange oculto) o lote que ainda esperava os 50 ms', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    await girar();
    m.fila.registrar('q1', 'A');
    m.fila.gravarMarcas(['q1']);

    m.fila.gravarJa(); // sem esperar os 50 ms
    await girar();

    expect(await doDisco(m.armazenamento)).toEqual([registro('q1', 'A', 1)]);
    expect((await m.armazenamento.carregar(CONTA, TENTATIVA, AGORA)).marcas).toEqual(['q1']);
  });

  it('deve a validade ser o prazoEm + 10 minutos', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    m.fila.registrar('q1', 'A');
    await passar(50);

    expect((await doDisco(m.armazenamento))[0]?.validaAte).toBe(PRAZO + 10 * 60 * 1000);
  });
});

describe('confirmar, coalescência e marcas', () => {
  it('deve APAGAR o registro quando o servidor confirma', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    await girar();
    m.fila.registrar('q1', 'A');
    await passar(50);
    expect(await doDisco(m.armazenamento)).toHaveLength(1);

    m.envios[0]?.resolver();
    await girar();
    await passar(50);

    expect(m.fila.estadoDe('q1').estado).toBe('salva');
    expect(await doDisco(m.armazenamento)).toEqual([]);
  });

  it('deve MANTER o registro quando o aluno mudou a escolha no meio do envio (a última escolha vence)', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    await girar();
    m.fila.registrar('q1', 'A');
    await passar(50);
    m.fila.registrar('q1', 'B'); // o PUT de A ainda está a caminho
    await passar(50);

    m.envios[0]?.resolver(); // a resposta VELHA chega
    await girar();
    await passar(50);

    expect(m.fila.estadoDe('q1')).toMatchObject({ escolha: 'B' });
    expect(await doDisco(m.armazenamento)).toEqual([registro('q1', 'B', 2)]); // a de A NÃO apagou a de B
    expect(m.envios).toHaveLength(2);
    m.envios[1]?.resolver();
    await girar();
    await passar(50);
    expect(await doDisco(m.armazenamento)).toEqual([]);
  });

  it('deve APAGAR o registro quando a escolha volta ao valor que o servidor já tem', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    await girar();
    m.fila.registrar('q1', 'A');
    await passar(50);
    m.envios[0]?.resolver(); // o servidor tem A
    await girar();
    await passar(50);
    m.fila.registrar('q1', 'B'); // pendente no disco
    await passar(50);
    expect(await doDisco(m.armazenamento)).toEqual([registro('q1', 'B', 2)]);
    m.envios[1]?.recusar(new TypeError('rede')); // o PUT de B falha e fica pendente
    await girar();

    m.fila.registrar('q1', 'A'); // o aluno volta atrás: o servidor já tem A
    await passar(50);

    expect(m.fila.estadoDe('q1').estado).toBe('salva');
    expect(await doDisco(m.armazenamento)).toEqual([]); // o pendente de B não pode voltar depois de recarregar
  });

  it('deve manter UM registro por questão, o da última escolha', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    await girar();

    m.fila.registrar('q1', 'A');
    m.fila.registrar('q1', 'B');
    m.fila.registrar('q1', 'C');
    await passar(50);

    expect(await doDisco(m.armazenamento)).toEqual([registro('q1', 'C', 3)]);
  });

  it('NÃO deve criar registro de resposta ao marcar para revisar (store separado)', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();
    await girar();

    m.fila.gravarMarcas(['q1', 'q2']);
    await passar(50);

    const carga = await m.armazenamento.carregar(CONTA, TENTATIVA, AGORA);
    expect(carga.pendentes).toEqual([]);
    expect(carga.marcas).toEqual(['q1', 'q2']);
    expect(m.fila.pendentes()).toEqual([]);
    expect(m.envios).toHaveLength(0);
  });
});

describe('retomar: carregar do disco antes do GET (D271)', () => {
  async function prepararDisco() {
    const banco = abrirBanco();
    const arm = criarArmazenamentoDaFila(banco);
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A', 5) },
      { tipo: 'gravar', registro: registro('q2', null, 2) },
      {
        tipo: 'gravarMarcas',
        registro: { ...registro('q1', 'A', 1), questaoIds: ['q2'] } as never,
      },
    ]);
    return { banco, arm };
  }

  it('deve trazer o que estava pendente como escolha LOCAL e retomar a sequência', async () => {
    const { banco, arm } = await prepararDisco();
    const m = montar({ banco, armazenamento: arm });

    expect(m.fila.estadoDoDisco().carga).toBe('carregando');
    await m.fila.carregarDoDisco();

    expect(m.fila.estadoDoDisco()).toEqual({ carga: 'pronta', bloqueada: false, falhou: false });
    expect(m.fila.estadoDe('q1')).toMatchObject({ estado: 'pendente', escolha: 'A' });
    expect(m.fila.estadoDe('q2')).toMatchObject({ estado: 'pendente', escolha: null });
    expect(m.fila.temEscolhaLocal()).toBe(true);
    expect(m.fila.carregadasDoDisco()).toBe(2);
    expect(m.envios).toHaveLength(0); // carregar NÃO envia: quem manda é o `retomar`, depois do GET
    m.fila.registrar('q1', 'B'); // a sequência continua de onde parou (5 + 1)
    await passar(50);
    expect((await doDisco(arm)).find((r) => r.questaoId === 'q1')).toMatchObject({
      alternativa: 'B',
      sequencia: 6,
    });
  });

  it('deve o restaurar do GET NUNCA sobrescrever o pendente carregado, só preencher o que não tem', async () => {
    const { banco, arm } = await prepararDisco();
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();

    m.fila.restaurar([
      { questaoId: 'q1', alternativa: 'E' }, // o servidor tem E, mas a escolha local pendente é A
      { questaoId: 'q3', alternativa: 'D' },
    ]);

    expect(m.fila.estadoDe('q1')).toMatchObject({ estado: 'pendente', escolha: 'A' });
    expect(m.fila.estadoDe('q3')).toMatchObject({ estado: 'salva', escolha: 'D' });
  });

  it('deve REENVIAR o que estava pendente ao retomar, e só então', async () => {
    const { banco, arm } = await prepararDisco();
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();

    m.fila.retomar();
    await girar();

    expect(m.ordem.sort()).toEqual(['put:q1:A', 'put:q2:null']);
  });

  it('deve ler as marcas do disco', async () => {
    const { banco, arm } = await prepararDisco();
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();

    expect(m.fila.marcasCarregadas()).toEqual(['q2']);
  });

  it('NUNCA deve ler nem enviar o que é de OUTRA conta', async () => {
    const banco = abrirBanco();
    const arm = criarArmazenamentoDaFila(banco);
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A', 1, { contaId: 'conta-b' }) },
    ]);
    const m = montar({ banco, armazenamento: arm });

    await m.fila.carregarDoDisco();
    m.fila.retomar();
    await girar();

    expect(m.fila.estadoDe('q1').estado).toBe('vazia');
    expect(m.envios).toHaveLength(0);
  });

  it('NÃO deve ler o disco quando a conta logada já é outra, nem enviar o que veio antes', async () => {
    const { banco, arm } = await prepararDisco();
    const conta = { atual: 'conta-b' as string | null };
    const m = montar({ banco, armazenamento: arm, conta });

    await m.fila.carregarDoDisco();
    m.fila.retomar();
    await girar();

    expect(m.fila.estadoDoDisco().carga).toBe('pronta');
    expect(m.fila.temEscolhaLocal()).toBe(false);
    expect(m.envios).toHaveLength(0);
  });

  it('NÃO deve enviar com a sessão de outra conta se a conta mudar entre o carregamento e o envio', async () => {
    const { banco, arm } = await prepararDisco();
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();
    m.conta.atual = 'conta-b'; // outro aluno entrou neste navegador

    m.fila.retomar();
    await girar();

    expect(m.envios).toHaveLength(0);
    expect(m.fila.pendentes()).toEqual([]); // a memória foi esvaziada (D257); o disco só a 5c apaga
    expect((await arm.carregar(CONTA, TENTATIVA, AGORA)).pendentes).toHaveLength(2);
  });

  it('deve DESCARTAR a fila e as marcas de uma tentativa encerrada, sem reenviar, e guardar quantas eram', async () => {
    const { banco, arm } = await prepararDisco();
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();

    await m.fila.descartarEncerrada();
    m.fila.retomar();
    await girar();

    expect(m.envios).toHaveLength(0);
    expect(m.fila.temEscolhaLocal()).toBe(false);
    expect(m.fila.marcasCarregadas()).toEqual([]);
    expect(m.fila.descartadasNoCarregamento()).toBe(2); // a 5c mostrará "N respostas não foram enviadas a tempo"
    expect(await arm.carregar(CONTA, TENTATIVA, AGORA)).toEqual({
      pendentes: [],
      naoContadas: [],
      marcas: [],
    });
  });

  it('deve RECARREGAR (nova instância sobre o mesmo banco) e achar o que a primeira deixou pendente', async () => {
    const banco = abrirBanco();
    const primeira = montar({ banco });
    await primeira.fila.carregarDoDisco();
    await girar();
    primeira.fila.registrar('q1', 'A');
    primeira.fila.registrar('q2', 'B');
    await passar(50);
    primeira.envios[1]?.resolver(); // só a q2 chegou ao servidor
    await girar();
    await passar(50);
    primeira.fila.descarregar(); // a página recarregou: a MEMÓRIA se perde, o disco não

    const segunda = montar({ banco });
    await segunda.fila.carregarDoDisco();
    segunda.fila.retomar();
    await girar();

    expect(segunda.fila.estadoDe('q1')).toMatchObject({ estado: 'enviando', escolha: 'A' });
    expect(segunda.fila.estadoDe('q2').estado).toBe('vazia'); // confirmada: o disco não a guardou mais
    expect(segunda.ordem).toEqual(['put:q1:A']);
  });

  it('deve cair para a memória e ligar o aviso quando a LEITURA falha (descarta o que não pôde ler)', async () => {
    const base = criarArmazenamentoDaFila(abrirBanco());
    const m = montar({
      armazenamento: { ...base, carregar: () => Promise.reject(new Error('leitura falhou')) },
    });

    await m.fila.carregarDoDisco();

    expect(m.fila.estadoDoDisco()).toEqual({ carga: 'pronta', bloqueada: false, falhou: true });
    expect(m.fila.temEscolhaLocal()).toBe(false);
    m.fila.registrar('q1', 'A'); // a prova segue funcionando em memória
    await girar();
    expect(m.envios).toHaveLength(1);
  });
});

describe('persistência: o limite e a falha isolados', () => {
  it('deve resolver a gravação na hora da falha e nunca rejeitar', async () => {
    const ligou = vi.fn();
    const p = criarPersistencia({
      armazenamento: {
        carregar: () => Promise.resolve({ pendentes: [], naoContadas: [], marcas: [] }),
        gravarLote: () => Promise.reject(new Error('x')),
        descartarTentativa: () => Promise.resolve(0),
        contarPendentesDaConta: () => Promise.resolve(0),
        apagarDaConta: () => Promise.resolve(),
        apagarDeOutrasContas: () => Promise.resolve(),
        limparNaAbertura: () => Promise.resolve(),
      },
      contaId: CONTA,
      tentativaId: TENTATIVA,
      prazoEm: () => PRAZO,
      agora: () => AGORA,
      aoFalhar: ligou,
    });

    const gravada = p.gravarEscolha('q1', 'A', 1);
    await passar(50);
    await gravada;

    expect(ligou).toHaveBeenCalledTimes(1);
    expect(p.falhou()).toBe(true);
  });
});

describe('números das questões descartadas (5b, para a mensagem da 5c)', () => {
  it('deve guardar em memória os NÚMEROS (posição + 1 na ordem da prova) das questões cujas pendentes foram descartadas', async () => {
    const banco = abrirBanco();
    const arm = criarArmazenamentoDaFila(banco);
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A', 1) },
      { tipo: 'gravar', registro: registro('q3', 'B', 1) },
      { tipo: 'gravar', registro: registro('q9', 'C', 1) }, // não é desta prova: não vira número
    ]);
    const m = montar({ banco, armazenamento: arm });
    await m.fila.carregarDoDisco();

    await m.fila.descartarEncerrada(['q3', 'q2', 'q1']); // a ordem da prova: q3 é a 1ª, q2 a 2ª, q1 a 3ª

    expect(m.fila.numerosDescartados()).toEqual([1, 3]);
    expect(m.fila.descartadasNoCarregamento()).toBe(3);
    expect(m.envios).toHaveLength(0);
  });

  it('deve não guardar número nenhum quando nada foi descartado (a tentativa não estava encerrada)', async () => {
    const m = montar();
    await m.fila.carregarDoDisco();

    expect(m.fila.numerosDescartados()).toEqual([]);
  });
});
