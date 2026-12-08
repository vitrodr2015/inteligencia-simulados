import type {
  ArmazenamentoDaFila,
  OperacaoDaFila,
  RegistroDaFila,
  RegistroDeMarcas,
} from './armazenamentoDaFila';

// A escrita da fila no disco (fatia 5a, D269). Agrupa as gravações em LOTE (no máximo uma transação por ~50 ms), sem nunca segurar a
// resposta do aluno: a memória já foi atualizada e o PUT só espera a gravação até o LIMITE de 1000 ms. Qualquer falha (erro, cota,
// bloqueio, IndexedDB pendurado) liga o aviso e a fila segue só em memória (o envio online continua igual).

/** `prazoEm` + 10 min: depois disso o registro é lixo e é apagado na abertura seguinte. */
export const MARGEM_DE_VALIDADE_MS = 10 * 60 * 1000;
/** Agrupamento das gravações: no máximo uma transação por este tempo. */
export const ATRASO_DO_LOTE_MS = 50;
/** Se a gravação não terminar em tanto tempo (IndexedDB pendurado, não só falha), o PUT sai assim mesmo e o aviso liga. */
export const LIMITE_DA_GRAVACAO_MS = 1000;

export interface TemposDaFila {
  /** 0 = sem temporizador (o lote sai na próxima microtarefa): usado pelos testes de tela com relógio falso. */
  readonly atrasoDoLoteMs: number;
  readonly limiteDaGravacaoMs: number;
}
export const TEMPOS_PADRAO: TemposDaFila = {
  atrasoDoLoteMs: ATRASO_DO_LOTE_MS,
  limiteDaGravacaoMs: LIMITE_DA_GRAVACAO_MS,
};

export interface OpcoesDaPersistencia {
  armazenamento: ArmazenamentoDaFila;
  contaId: string;
  tentativaId: string;
  /** O `prazoEm` da tentativa em ms, ou null se ainda não se sabe (então NÃO se grava e o aviso liga). */
  prazoEm: () => number | null;
  agora: () => number;
  /** A persistência falhou (uma vez só): liga o aviso fixo. */
  aoFalhar: () => void;
  tempos?: TemposDaFila;
}

export interface PersistenciaDaFila {
  /** Grava a escolha (a de sequência `sequencia`). Resolve quando gravou OU quando desistiu (falha ou limite de 1 s); nunca rejeita. */
  gravarEscolha(questaoId: string, alternativa: string | null, sequencia: number): Promise<void>;
  /** A resposta foi confirmada pelo servidor: apaga o registro SÓ se a `sequencia` gravada for esta. */
  apagarSeIgual(questaoId: string, sequencia: number): void;
  /** As marcas de revisão da tentativa (lista vazia apaga o registro). */
  gravarMarcas(questaoIds: readonly string[]): void;
  /** Grava o lote JÁ, sem esperar (pagehide e visibilitychange oculto: melhor esforço). */
  gravarJa(): Promise<void>;
  descartarTentativa(): Promise<number>;
  /** A tentativa ENCERROU (D273): o que ainda está pendente no disco vira `naoContada` e o lote sai já (um recarregamento pode vir logo). */
  marcarNaoContadas(): void;
  /** Para a fábrica avisar uma falha que veio de fora (por exemplo, a leitura do carregamento). */
  falhar(): void;
  falhou(): boolean;
}

interface Item {
  readonly operacao: OperacaoDaFila;
  readonly concluir: () => void;
}

export function criarPersistencia(opcoes: OpcoesDaPersistencia): PersistenciaDaFila {
  const { armazenamento, contaId, tentativaId } = opcoes;
  const tempos = opcoes.tempos ?? TEMPOS_PADRAO;
  let falhou = false;
  let fila: Item[] = [];
  let temporizador: ReturnType<typeof setTimeout> | null = null;
  let agendado = false;

  function falhar() {
    if (falhou) return;
    falhou = true;
    // Daqui em diante é só memória: nada mais espera o disco.
    const pendentes = fila;
    fila = [];
    for (const item of pendentes) item.concluir();
    opcoes.aoFalhar();
  }

  async function gravar() {
    if (temporizador !== null) clearTimeout(temporizador);
    temporizador = null;
    agendado = false;
    const lote = fila;
    fila = [];
    if (lote.length === 0) return;
    try {
      await armazenamento.gravarLote(lote.map((item) => item.operacao));
    } catch {
      falhar();
    } finally {
      for (const item of lote) item.concluir();
    }
  }

  function agendar() {
    if (agendado || falhou) return;
    agendado = true;
    if (tempos.atrasoDoLoteMs <= 0) {
      queueMicrotask(() => void gravar());
    } else {
      temporizador = setTimeout(() => void gravar(), tempos.atrasoDoLoteMs);
    }
  }

  function enfileirar(operacao: OperacaoDaFila): Promise<void> {
    if (falhou) return Promise.resolve();
    return new Promise<void>((resolver) => {
      fila.push({ operacao, concluir: resolver });
      agendar();
    });
  }

  function validaAte(): number | null {
    const prazo = opcoes.prazoEm();
    return prazo !== null && Number.isFinite(prazo) ? prazo + MARGEM_DE_VALIDADE_MS : null;
  }

  return {
    gravarEscolha(questaoId, alternativa, sequencia) {
      if (falhou) return Promise.resolve();
      const validade = validaAte();
      if (validade === null) {
        falhar(); // sem o prazo não há como dar validade ao registro: não grava e avisa
        return Promise.resolve();
      }
      const registro: RegistroDaFila = {
        contaId,
        tentativaId,
        questaoId,
        alternativa,
        sequencia,
        estado: 'pendente',
        atualizadoEm: opcoes.agora(),
        validaAte: validade,
      };
      const gravada = enfileirar({ tipo: 'gravar', registro });
      // O limite de 1 s: um IndexedDB pendurado não pode segurar o envio.
      return new Promise<void>((resolver) => {
        const limite = setTimeout(() => {
          falhar();
          resolver();
        }, tempos.limiteDaGravacaoMs);
        void gravada.then(() => {
          clearTimeout(limite);
          resolver();
        });
      });
    },

    apagarSeIgual(questaoId, sequencia) {
      void enfileirar({ tipo: 'apagarSeIgual', contaId, tentativaId, questaoId, sequencia });
    },

    gravarMarcas(questaoIds) {
      if (questaoIds.length === 0) {
        void enfileirar({ tipo: 'apagarMarcas', contaId, tentativaId });
        return;
      }
      const validade = validaAte();
      if (validade === null) {
        falhar();
        return;
      }
      const registro: RegistroDeMarcas = {
        contaId,
        tentativaId,
        questaoIds: [...questaoIds],
        atualizadoEm: opcoes.agora(),
        validaAte: validade,
      };
      void enfileirar({ tipo: 'gravarMarcas', registro });
    },

    gravarJa: () => gravar(),

    marcarNaoContadas() {
      if (falhou) return;
      void enfileirar({ tipo: 'naoContadasDaTentativa', contaId, tentativaId });
      void gravar();
    },

    async descartarTentativa() {
      // O que está na fila de gravação desta tentativa não vale mais.
      const pendentes = fila;
      fila = [];
      for (const item of pendentes) item.concluir();
      try {
        return await armazenamento.descartarTentativa(contaId, tentativaId);
      } catch {
        falhar();
        return 0;
      }
    },

    falhar,
    falhou: () => falhou,
  };
}
