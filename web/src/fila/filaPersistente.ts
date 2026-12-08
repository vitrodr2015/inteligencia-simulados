import { criarFilaEmMemoria, type OpcoesDaFila } from '../tentativa/filaEmMemoria';
import type { ArmazenamentoDaFila } from './armazenamentoDaFila';
import { registrarGravador } from './lotesEmAberto';
import { criarPersistencia, type TemposDaFila } from './persistenciaDaFila';

/** Entre duas rodadas de reenvio disparadas por evento (`online`, `visibilitychange`) passa no mínimo isto (D272): rajada não vira laço. */
export const INTERVALO_MINIMO_DA_RODADA_MS = 1000;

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
  /** O `retomar` (depois do GET) já aconteceu: antes disso nenhum evento manda enviar o que veio do disco. */
  let retomada = false;
  let semRede = false;
  let ultimaRodada = Number.NEGATIVE_INFINITY;
  let desregistrar: (() => void) | null = null;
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
      // Os `pendente` e os `naoContada` (a tentativa encerrou antes de elas chegarem): se o GET mostrar a tentativa encerrada, são
      // todas "não enviadas a tempo" (D273).
      idsCarregados = [...lido.pendentes, ...lido.naoContadas].map((r) => r.questaoId);
      marcas = lido.marcas;
    } catch {
      // Falha de LEITURA (ou banco bloqueado por mais de 5 s): descarta o que não pôde ler, segue em memória e avisa.
      persistencia.falhar();
    }
    mudar({ carga: 'pronta', bloqueada: false });
  }

  function carregarDoDisco(): Promise<void> {
    // Esta fila entra no registro dos lotes em aberto (o logout manda gravar todos antes de contar o que está pendente).
    desregistrar ??= registrarGravador(() => persistencia.gravarJa());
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
    retomar() {
      retomada = true;
      fila.retomar();
    },

    /**
     * Uma rodada de reenvio por EVENTO (`online`, `visibilitychange` visível; D272): `tentarAgora()`, no máximo uma por
     * `INTERVALO_MINIMO_DA_RODADA_MS`. Nada sai antes do `retomar` (o GET ainda não confirmou que a tentativa segue aberta) nem com a
     * fila encerrada ou descartada. Devolve se a rodada aconteceu.
     */
    rodadaPorEvento(): boolean {
      if (!retomada || fila.encerramento() !== null) return false;
      const agora = opcoes.agora();
      if (agora - ultimaRodada < INTERVALO_MINIMO_DA_RODADA_MS) return false;
      ultimaRodada = agora;
      fila.tentarAgora();
      return true;
    },

    /**
     * O navegador avisou `offline`/`online`. É só uma DICA (`navigator.onLine` mente): `offline` NÃO para nada, só adianta o aviso
     * "Sem conexão"; `online` o desliga. O envio continua dependendo do resultado real de cada PUT.
     */
    informarRede(online: boolean) {
      if (semRede === !online) return;
      semRede = !online;
      mudar({});
    },
    semRede: (): boolean => semRede,

    /**
     * O aluno SAIU de verdade da tela final (D273): apaga a fila e as marcas dessa tentativa do disco. Só a aba que foi dona dela chama
     * isto. Não toca em nada de outra tentativa nem de outra conta.
     */
    async limparAoSairDaTelaFinal(): Promise<void> {
      await persistencia.descartarTentativa();
    },

    /** A fila sai de cena: a memória se esvazia (o disco não) e ela deixa o registro dos lotes em aberto. */
    descarregar() {
      desregistrar?.();
      desregistrar = null;
      fila.descarregar();
    },

    /**
     * O GET mostrou a tentativa ENCERRADA: descarta a fila e as marcas dela no disco SEM reenviar nada, e guarda quantas respostas
     * eram e QUAIS (os números das questões, a posição + 1 na ordem da prova: `ordemDasQuestoes`) para a 5c mostrar "N respostas não
     * foram enviadas a tempo". Só em memória. Idempotente.
     */
    descartarEncerrada(ordemDasQuestoes: readonly string[] = []): Promise<void> {
      descarte ??= (async () => {
        descartadas = idsCarregados.length;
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
    gravarJa: (): Promise<void> => persistencia.gravarJa(),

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
