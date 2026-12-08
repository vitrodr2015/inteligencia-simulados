import { criarFilaEmMemoria, type OpcoesDaFila } from '../tentativa/filaEmMemoria';
import type { ArmazenamentoDaFila } from './armazenamentoDaFila';
import { criarPersistencia, type TemposDaFila } from './persistenciaDaFila';

// A FILA PERSISTENTE (fatia 5a, D268, D269 e D271): a fila em memória da 4b ligada ao disco. A interface `FilaDeRespostas` NÃO muda;
// aqui só se acrescenta o que a tela precisa para RETOMAR depois de recarregar (carregar antes do primeiro GET, descartar o que o
// servidor já encerrou) e para avisar quando o disco falha.

export interface EstadoDoDisco {
  /** `carregando` até a leitura do disco acabar (com sucesso ou não): a tela só faz o primeiro GET depois de `pronta`. */
  readonly carga: 'carregando' | 'pronta';
  /** O upgrade do banco está bloqueado por outra aba (a tela pede para fechar as outras abas). */
  readonly bloqueada: boolean;
  /** O armazenamento falhou: a fila segue só em memória e o aviso fixo aparece. */
  readonly falhou: boolean;
}

export interface OpcoesDaFilaPersistente extends Omit<OpcoesDaFila, 'persistencia'> {
  armazenamento: ArmazenamentoDaFila;
  /** O `prazoEm` da tentativa em ms (para a validade dos registros), ou null se ainda não se sabe. */
  prazoEm: () => number | null;
  agora: () => number;
  tempos?: TemposDaFila;
}

export function criarFilaPersistente(opcoes: OpcoesDaFilaPersistente) {
  let estado: EstadoDoDisco = { carga: 'carregando', bloqueada: false, falhou: false };
  const ouvintes = new Set<() => void>();
  let versao = 0;
  let carregadas = 0;
  let descartadas = 0;
  let idsCarregados: readonly string[] = [];
  let numerosDescartados: readonly number[] = [];
  let marcas: readonly string[] = [];
  let carga: Promise<void> | null = null;
  let descarte: Promise<void> | null = null;

  function mudar(parte: Partial<EstadoDoDisco>) {
    estado = { ...estado, ...parte };
    versao += 1;
    for (const ouvinte of [...ouvintes]) ouvinte();
  }

  const persistencia = criarPersistencia({
    armazenamento: opcoes.armazenamento,
    contaId: opcoes.contaId,
    tentativaId: opcoes.tentativaId,
    prazoEm: opcoes.prazoEm,
    agora: opcoes.agora,
    aoFalhar: () => mudar({ falhou: true }),
    ...(opcoes.tempos ? { tempos: opcoes.tempos } : {}),
  });
  const fila = criarFilaEmMemoria({
    contaId: opcoes.contaId,
    tentativaId: opcoes.tentativaId,
    enviar: opcoes.enviar,
    contaAtual: opcoes.contaAtual,
    ...(opcoes.aoEvento ? { aoEvento: opcoes.aoEvento } : {}),
    persistencia,
  });

  async function lerDoDisco() {
    // Só a conta desta aba: com outra conta logada nada do disco é lido (D257).
    if (opcoes.contaAtual() !== opcoes.contaId) {
      mudar({ carga: 'pronta' });
      return;
    }
    try {
      const lido = await opcoes.armazenamento.carregar(
        opcoes.contaId,
        opcoes.tentativaId,
        opcoes.agora(),
        { aoBloquear: () => mudar({ bloqueada: true }) },
      );
      fila.carregar(
        lido.pendentes.map((r) => ({
          questaoId: r.questaoId,
          alternativa: r.alternativa,
          sequencia: r.sequencia,
        })),
      );
      carregadas = lido.pendentes.length;
      idsCarregados = lido.pendentes.map((r) => r.questaoId);
      marcas = lido.marcas;
    } catch {
      // Falha de LEITURA (ou banco bloqueado por mais de 5 s): descarta o que não pôde ler, segue em memória e avisa.
      persistencia.falhar();
    }
    mudar({ carga: 'pronta', bloqueada: false });
  }

  function carregarDoDisco(): Promise<void> {
    carga ??= lerDoDisco();
    return carga;
  }

  return {
    ...fila,

    /** Lê o disco ANTES do primeiro GET (D271). Idempotente; `recarregar` força uma nova leitura (StrictMode). */
    carregarDoDisco,
    recarregar(): Promise<void> {
      carga = null;
      return carregarDoDisco();
    },

    /** Reenvia o que veio do disco, depois do GET (conta conferida, recuo e Retry-After de sempre). */
    retomar: () => fila.retomar(),

    /**
     * O GET mostrou a tentativa ENCERRADA: descarta a fila e as marcas dela no disco SEM reenviar nada, e guarda quantas respostas
     * eram e QUAIS (os números das questões, a posição + 1 na ordem da prova: `ordemDasQuestoes`) para a 5c mostrar "N respostas não
     * foram enviadas a tempo". Só em memória. Idempotente.
     */
    descartarEncerrada(ordemDasQuestoes: readonly string[] = []): Promise<void> {
      descarte ??= (async () => {
        descartadas = carregadas;
        numerosDescartados = idsCarregados
          .map((id) => ordemDasQuestoes.indexOf(id) + 1)
          .filter((numero) => numero > 0)
          .sort((a, b) => a - b);
        fila.esquecerCarregadas();
        marcas = [];
        await persistencia.descartarTentativa();
      })();
      return descarte;
    },

    /** Marcas de revisão (store separado: uma marca nunca cria resposta pendente). */
    marcasCarregadas: (): readonly string[] => marcas,
    gravarMarcas(questaoIds: readonly string[]) {
      marcas = questaoIds;
      persistencia.gravarMarcas(questaoIds);
    },

    /** Grava o lote já (pagehide e visibilitychange oculto): melhor esforço, sem esperar. */
    gravarJa: () => persistencia.gravarJa(),

    estadoDoDisco: (): EstadoDoDisco => estado,
    ouvirEstadoDoDisco(aoMudar: () => void) {
      ouvintes.add(aoMudar);
      return () => ouvintes.delete(aoMudar);
    },
    versaoDoDisco: () => versao,
    /** Quantas respostas pendentes vieram do disco e foram descartadas porque o servidor já encerrou a tentativa (para a 5c). */
    descartadasNoCarregamento: () => descartadas,
    /** Os NÚMEROS das questões cujas respostas pendentes foram descartadas (a 5c os usa na mensagem). */
    numerosDescartados: (): readonly number[] => numerosDescartados,
    carregadasDoDisco: () => carregadas,
    /** Só para testes: o aviso de falha ligado de fora. */
    persistenciaFalhou: () => persistencia.falhou(),
  };
}

export type FilaPersistente = ReturnType<typeof criarFilaPersistente>;
