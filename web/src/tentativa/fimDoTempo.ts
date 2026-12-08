import {
  restanteMinimoMs,
  type Amostra,
  type RelogioDoServidor,
} from '../relogio/relogioDoServidor';
import type { FilaDeRespostas } from './FilaDeRespostas';
import type { Finalizador, MotivoDaFalhaDoFinalizar } from './finalizar';
import type { MotivoDeEncerramento, NotaDaTentativa } from './resultadoDoEnvio';

// A SEQUÊNCIA DO 0:00 (D259). NUNCA finaliza no escuro: finalizar é irreversível e um relógio errado encerraria a prova antes da
// hora. Por isso, antes de finalizar sozinho, confere com o servidor (GET). Execução ÚNICA (single-flight), mesmo com o tique do
// contador e o `visibilitychange` disparando juntos. As três constantes ficam aqui, nomeadas, num só lugar.

/** Se o servidor ainda mostra MAIS que isto de tempo restante (limite inferior), o relógio local errou: ressincroniza e segue contando. */
export const LIMITE_PARA_RESSINCRONIZAR_MS = 5000;
/** Tempo máximo da conferência (o GET do 0:00). Passado isto, provavelmente está offline: segue para travar e finalizar. */
export const TEMPO_DO_GET_DO_FIM_MS = 2000;
/** Tempo máximo de espera dos envios pendentes antes de finalizar. */
export const ESPERA_DOS_ENVIOS_MS = 3000;

export type FaseDoFim = 'contando' | 'conferindo' | 'enviando' | 'terminou' | 'falhou';

export interface EstadoDoFim {
  readonly fase: FaseDoFim;
  /** Quantas vezes o relógio foi ressincronizado por uma conferência (a tela anuncia cada uma). */
  readonly ajustes: number;
  /** Só em `falhou`. */
  readonly motivoDaFalha: MotivoDaFalhaDoFinalizar | null;
  /** Quem começou o encerramento: o 0:00 (`tempo`) ou o botão (`aluno`, D264); null enquanto conta. */
  readonly origem: 'tempo' | 'aluno' | null;
  /** Só em `terminou`: o que o servidor disse (motivo) e a lista branca do 200 (nota), ou null se não veio (D263). */
  readonly resultado: {
    readonly motivo: MotivoDeEncerramento | null;
    readonly nota: NotaDaTentativa | null;
    /** O 200 do finalizar: a tela final aparece (com a nota, ou NEUTRA se a nota não veio, D267). */
    readonly doFinalizar: boolean;
  } | null;
}

export interface ConferenciaDoServidor {
  readonly tentativa: { readonly status: string; readonly prazoEm: string };
  readonly amostra: Amostra | null;
}

export interface OpcoesDoFim {
  relogio: RelogioDoServidor;
  fila: FilaDeRespostas;
  /** O GET do 0:00, medido. Lança em erro de rede, 5xx e quando o sinal aborta. */
  conferir: (sinal: AbortSignal) => Promise<ConferenciaDoServidor>;
  finalizador: Finalizador;
  /** O servidor encerrou a tentativa (pelo GET ou pelo finalizar): a tela chama `fila.encerrar(motivo)`. */
  aoTerminar: (motivo: MotivoDeEncerramento | null) => void;
}

function motivoDoStatus(status: string): MotivoDeEncerramento | null {
  return status === 'FINALIZADA' || status === 'EXPIRADA' ? status : null;
}

export function criarFimDoTempo(opcoes: OpcoesDoFim) {
  let estado: EstadoDoFim = {
    fase: 'contando',
    ajustes: 0,
    motivoDaFalha: null,
    origem: null,
    resultado: null,
  };
  let execucao: Promise<void> | null = null;
  let descartado = false;
  let aoTerminar = opcoes.aoTerminar;
  let versao = 0;
  const ouvintes = new Set<() => void>();

  function mudar(proximo: Partial<EstadoDoFim>) {
    estado = { ...estado, ...proximo };
    versao += 1;
    for (const ouvinte of [...ouvintes]) ouvinte();
  }

  function terminar(
    motivo: MotivoDeEncerramento | null,
    nota: NotaDaTentativa | null = null,
    doFinalizar = false,
  ) {
    mudar({ fase: 'terminou', motivoDaFalha: null, resultado: { motivo, nota, doFinalizar } });
    aoTerminar(motivo);
  }

  /** O finalizar e o que sai dele. Também é o "Tentar de novo" (a entrada já está travada e os envios já foram esperados). */
  async function finalizar() {
    mudar({ fase: 'enviando', motivoDaFalha: null });
    const resultado = await opcoes.finalizador.executar();
    if (descartado || resultado.tipo === 'parado') return;
    if (resultado.tipo === 'terminou')
      terminar(resultado.motivo, resultado.nota, resultado.doFinalizar);
    else mudar({ fase: 'falhou', motivoDaFalha: resultado.motivo });
  }

  /** Passos (c) e (d): trava a entrada, envia o que está pendente (no máximo 3 s) e só então finaliza. */
  async function travarEFinalizar() {
    opcoes.fila.travar();
    mudar({ fase: 'enviando', motivoDaFalha: null });
    await opcoes.fila.aguardarEnvios(ESPERA_DOS_ENVIOS_MS);
    if (descartado) return;
    await finalizar();
  }

  async function executar() {
    // A tentativa já foi encerrada por outro caminho (409 de um PUT, GET do mount): nada a conferir.
    const jaEncerrada = opcoes.fila.encerramento();
    if (jaEncerrada !== null) {
      terminar(jaEncerrada.motivo);
      return;
    }
    mudar({ fase: 'conferindo', origem: 'tempo' });

    // 2. GET com limite de 2 s (o limite é de relógio da máquina, não do servidor).
    const controlador = new AbortController();
    const limite = setTimeout(() => controlador.abort(), TEMPO_DO_GET_DO_FIM_MS);
    let conferencia: ConferenciaDoServidor | null = null;
    try {
      conferencia = await opcoes.conferir(controlador.signal);
    } catch {
      conferencia = null; // (d) rede, 5xx ou estourou os 2 s: provavelmente offline
    } finally {
      clearTimeout(limite);
    }
    if (descartado) return;

    if (conferencia !== null) {
      const { tentativa, amostra } = conferencia;
      // (a) o servidor já encerrou: usa o caminho existente (`encerrar`) e NÃO chama o finalizar.
      if (tentativa.status !== 'EM_ANDAMENTO') {
        terminar(motivoDoStatus(tentativa.status));
        return;
      }
      // (b) ainda sobra tempo de verdade no servidor: o relógio local errou. Ressincroniza (janela só com esta amostra) e segue.
      // Com `Date` vale o limite A; sem `Date`, o limite B (`tempoRestanteSegundos`, D262); com os dois, o menor.
      const prazoMs = Date.parse(tentativa.prazoEm);
      if (amostra !== null) {
        const restante = restanteMinimoMs(
          Number.isFinite(prazoMs) ? prazoMs : null,
          [amostra],
          opcoes.relogio.local,
          amostra.tentativaId ?? undefined,
        );
        if (restante !== null && restante > LIMITE_PARA_RESSINCRONIZAR_MS) {
          opcoes.relogio.reiniciarCom(amostra);
          mudar({ fase: 'contando', ajustes: estado.ajustes + 1, origem: null });
          return;
        }
      }
      // Sem amostra válida (GET sem `Date`) não dá para provar que ainda sobra tempo: segue como em (c).
    }
    await travarEFinalizar();
  }

  return {
    estado: (): EstadoDoFim => estado,
    obterVersao: () => versao,
    ouvir(aoMudar: () => void) {
      ouvintes.add(aoMudar);
      return () => {
        ouvintes.delete(aoMudar);
      };
    },

    /** O contador chegou a 0:00. Execução ÚNICA: chamadas enquanto roda devolvem a mesma promessa; só roda em `contando`. */
    iniciar(): Promise<void> {
      if (execucao !== null) return execucao;
      if (estado.fase !== 'contando' || descartado) return Promise.resolve();
      execucao = executar().finally(() => {
        execucao = null;
      });
      return execucao;
    },

    /**
     * O aluno confirmou "Finalizar prova" (D264). A MESMA máquina do 0:00 (travar, esperar os envios, finalizar), mas SEM a
     * conferência do tempo: o aluno decidiu. Execução ÚNICA e só em `contando`: duplo clique e 0:00 juntos rodam uma vez só.
     */
    finalizarAgora(): Promise<void> {
      if (execucao !== null) return execucao;
      if (estado.fase !== 'contando' || descartado) return Promise.resolve();
      const jaEncerrada = opcoes.fila.encerramento();
      if (jaEncerrada !== null) {
        terminar(jaEncerrada.motivo);
        return Promise.resolve();
      }
      mudar({ origem: 'aluno' });
      execucao = travarEFinalizar().finally(() => {
        execucao = null;
      });
      return execucao;
    },

    /** "Tentar de novo" depois de uma falha persistente do finalizar. */
    tentarDeNovo(): Promise<void> {
      if (execucao !== null || estado.fase !== 'falhou' || descartado)
        return execucao ?? Promise.resolve();
      execucao = finalizar().finally(() => {
        execucao = null;
      });
      return execucao;
    },

    /** A tela saiu (ou a sessão acabou): nada mais acontece. */
    parar() {
      descartado = true;
      opcoes.finalizador.parar();
    },

    /** Troca quem recebe o aviso de que a tentativa terminou (a tela, que muda a cada desenho). */
    definirAoTerminar(novo: (motivo: MotivoDeEncerramento | null) => void) {
      aoTerminar = novo;
    },

    /** Sob o StrictMode o efeito roda, desmonta e roda de novo. */
    reabrir() {
      descartado = false;
    },
  };
}

export type FimDoTempo = ReturnType<typeof criarFimDoTempo>;
