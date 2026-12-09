import { ehUuid } from '../api/erro';

// O view-model do histórico por LISTA BRANCA (D279). O servidor é tratado como hostil: o item só leva os campos conhecidos, validados
// um a um; o item inválido é descartado SOZINHO (a lista segue e a tela avisa quantos foram ocultados); qualquer campo extra é ignorado.
// Módulo PURO: nada aqui fala com a rede nem com a tela.

export type StatusDaTentativa = 'EM_ANDAMENTO' | 'FINALIZADA' | 'EXPIRADA';

export interface ItemDoHistorico {
  readonly id: string;
  readonly provaId: string;
  readonly tituloDaProva: string;
  readonly status: StatusDaTentativa;
  readonly iniciadaEm: string;
  readonly prazoEm: string;
  readonly finalizadaEm: string | null;
  /** Sempre null em andamento (o acerto só existe depois de encerrada, D75), mesmo que o servidor mande outra coisa. */
  readonly acertos: number | null;
  readonly nota: number | null;
  readonly total: number;
}

export interface PaginaDoHistorico {
  readonly itens: readonly ItemDoHistorico[];
  /** Quantos itens desta página vieram inválidos e foram descartados. */
  readonly ocultados: number;
  readonly pagina: number;
  readonly totalPaginas: number;
  readonly totalElementos: number;
}

const STATUS: readonly string[] = ['EM_ANDAMENTO', 'FINALIZADA', 'EXPIRADA'];

const ehInteiro = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0;

const ehInstante = (valor: unknown): valor is string =>
  typeof valor === 'string' && Number.isFinite(Date.parse(valor));

/** Um item do servidor ou null se não servir. Só os campos da lista branca saem daqui. */
export function paraItem(bruto: unknown): ItemDoHistorico | null {
  if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) return null;
  const {
    id,
    provaId,
    tituloDaProva,
    status,
    iniciadaEm,
    prazoEm,
    finalizadaEm,
    acertos,
    nota,
    total,
  } = bruto as Record<string, unknown>;
  if (!ehUuid(id) || typeof provaId !== 'string' || typeof tituloDaProva !== 'string') return null;
  if (typeof status !== 'string' || !STATUS.includes(status)) return null;
  if (!ehInstante(iniciadaEm) || !ehInstante(prazoEm) || !ehInteiro(total)) return null;
  if (finalizadaEm !== null && !ehInstante(finalizadaEm)) return null;
  if ((acertos !== null && !ehInteiro(acertos)) || (nota !== null && !ehInteiro(nota))) return null;
  const emAndamento = status === 'EM_ANDAMENTO';
  return {
    id,
    provaId,
    tituloDaProva,
    status: status as StatusDaTentativa,
    iniciadaEm,
    prazoEm,
    finalizadaEm: emAndamento ? null : finalizadaEm,
    acertos: emAndamento ? null : acertos,
    nota: emAndamento ? null : nota,
    total,
  };
}

/** Uma página do servidor ou null se o envelope não serve (aí a tela mostra "Tentar de novo", nunca uma lista inventada). */
export function paraPagina(corpo: unknown): PaginaDoHistorico | null {
  if (typeof corpo !== 'object' || corpo === null) return null;
  const { conteudo, pagina, totalPaginas, totalElementos } = corpo as Record<string, unknown>;
  if (!Array.isArray(conteudo)) return null;
  if (!ehInteiro(pagina) || !ehInteiro(totalPaginas) || !ehInteiro(totalElementos)) return null;
  const itens = conteudo.map(paraItem).filter((item): item is ItemDoHistorico => item !== null);
  return { itens, ocultados: conteudo.length - itens.length, pagina, totalPaginas, totalElementos };
}

/**
 * Junta as páginas na ORDEM DE CHEGADA, sem repetir id: uma tentativa nova desloca as páginas, e o mesmo item pode vir de novo na
 * página seguinte. Vale o PRIMEIRO que chegou.
 */
export function juntarPaginas(paginas: readonly PaginaDoHistorico[]): {
  itens: ItemDoHistorico[];
  ocultados: number;
} {
  const vistos = new Set<string>();
  const itens: ItemDoHistorico[] = [];
  let ocultados = 0;
  for (const pagina of paginas) {
    ocultados += pagina.ocultados;
    for (const item of pagina.itens) {
      if (vistos.has(item.id)) continue;
      vistos.add(item.id);
      itens.push(item);
    }
  }
  return { itens, ocultados };
}

/** Há próxima página? (pagina + 1 < totalPaginas), pela ÚLTIMA página carregada. */
export const temProximaPagina = (ultima: PaginaDoHistorico): boolean =>
  ultima.pagina + 1 < ultima.totalPaginas;

/** A ação do item: só EM_ANDAMENTO retoma; só as encerradas têm resultado. */
export const acaoDoItem = (item: ItemDoHistorico): 'retomar' | 'verResultado' =>
  item.status === 'EM_ANDAMENTO' ? 'retomar' : 'verResultado';

/**
 * A nota mostrada ("Nota: X de Y"): nota ETEC = nº de acertos. Em andamento NUNCA tem nota. Encerrada sem `acertos` (ou com acertos
 * maior que o total, que não faz sentido) é "indisponível": nunca 0, nunca um número recalculado.
 */
export function notaDoItem(
  item: ItemDoHistorico,
):
  | { tipo: 'nenhuma' }
  | { tipo: 'indisponivel' }
  | { tipo: 'nota'; acertos: number; total: number } {
  if (item.status === 'EM_ANDAMENTO') return { tipo: 'nenhuma' };
  if (item.acertos === null || item.acertos > item.total) return { tipo: 'indisponivel' };
  return { tipo: 'nota', acertos: item.acertos, total: item.total };
}
