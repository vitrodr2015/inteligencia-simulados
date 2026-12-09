import type { QuestaoParaTela } from '../questao/paraTela';

// O view-model do resultado (D278): montado por LISTA BRANCA. Só os campos conhecidos são copiados e validados; qualquer outro
// campo que o servidor mande (um campo de tempo, um `html`, um `gabaritoOficial`) é IGNORADO e nunca chega a um componente.
// Tudo aqui é função pura. É a ÚNICA porta de entrada do gabarito e da explicação no app.

const LETRAS = ['A', 'B', 'C', 'D', 'E'] as const;

export type EstadoDaQuestao = 'certa' | 'errada' | 'emBranco';

/** Um item que passou na validação. */
export interface ItemDoResultado {
  readonly questaoId: string;
  readonly ordem: number;
  readonly gabarito: string;
  readonly marcada: string | null;
  readonly estado: EstadoDaQuestao;
  readonly explicacao: string | null;
}

/** Um item cujas letras não fecham (ou que faltou): nada dele é mostrado, nem gabarito nem estado. */
export interface ItemIndisponivel {
  readonly questaoId: string;
  readonly indisponivel: true;
}

export type ItemDoResultadoParaTela = ItemDoResultado | ItemIndisponivel;

export interface ResultadoParaTela {
  readonly nota: number;
  readonly total: number;
  readonly acertos: number;
  readonly erros: number;
  readonly emBranco: number;
  readonly itens: readonly ItemDoResultadoParaTela[];
}

const ehLetra = (valor: unknown): valor is string =>
  typeof valor === 'string' && (LETRAS as readonly string[]).includes(valor);
const ehContagem = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isInteger(valor) && valor >= 0;

function paraItem(bruto: unknown): ItemDoResultadoParaTela | null {
  if (typeof bruto !== 'object' || bruto === null) return null;
  const { questaoId, ordem, gabarito, alternativaMarcada, correta, explicacao } = bruto as Record<
    string,
    unknown
  >;
  if (typeof questaoId !== 'string' || questaoId === '') return null; // sem como juntar com a questão: descartado
  const indisponivel: ItemIndisponivel = { questaoId, indisponivel: true };

  if (!ehLetra(gabarito)) return indisponivel;
  if (alternativaMarcada !== null && !ehLetra(alternativaMarcada)) return indisponivel;
  if (typeof correta !== 'boolean') return indisponivel;
  // `correta` tem de concordar com as letras: marcada igual ao gabarito é true; em branco é false.
  if (correta !== (alternativaMarcada !== null && alternativaMarcada === gabarito)) {
    return indisponivel;
  }
  if (typeof ordem !== 'number' || !Number.isInteger(ordem)) return indisponivel;

  return {
    questaoId,
    ordem,
    gabarito,
    marcada: alternativaMarcada,
    estado: alternativaMarcada === null ? 'emBranco' : correta ? 'certa' : 'errada',
    explicacao: typeof explicacao === 'string' && explicacao !== '' ? explicacao : null,
  };
}

/** null: a resposta não serve (números inválidos ou `itens` que não é lista); a tela mostra o erro, nunca números inventados. */
export function paraResultado(bruto: unknown): ResultadoParaTela | null {
  if (typeof bruto !== 'object' || bruto === null) return null;
  const { nota, total, acertos, erros, emBranco, itens } = bruto as Record<string, unknown>;
  if (
    !ehContagem(nota) ||
    !ehContagem(total) ||
    !ehContagem(acertos) ||
    !ehContagem(erros) ||
    !ehContagem(emBranco)
  ) {
    return null;
  }
  if (!Array.isArray(itens)) return null;
  const lista: ItemDoResultadoParaTela[] = [];
  for (const item of itens as unknown[]) {
    const convertido = paraItem(item);
    if (convertido !== null) lista.push(convertido);
  }
  return { nota, total, acertos, erros, emBranco, itens: lista };
}

// ---------------------------------------------------------------------------------------------------------------------
// A junção com o snapshot da tentativa e o filtro.
// ---------------------------------------------------------------------------------------------------------------------

/** Uma questão da prova (do GET da tentativa) com o que o resultado diz dela. */
export interface LinhaDaRevisao {
  /** Posição na prova, de 1 a N (a ordem das questões do GET da tentativa). */
  readonly numero: number;
  readonly questao: QuestaoParaTela;
  readonly item: ItemDoResultadoParaTela | null;
}

export interface Revisao {
  readonly linhas: readonly LinhaDaRevisao[];
  /** Os itens do resultado não são as questões da prova (quantidade diferente): a tela avisa, sem esconder o que existe. */
  readonly divergente: boolean;
}

/** A junção é SEMPRE pelo `questaoId`, nunca pela posição. `questoes` já vem na ordem da prova. */
export function juntar(
  questoes: readonly QuestaoParaTela[],
  resultado: ResultadoParaTela,
): Revisao {
  const porId = new Map<string, ItemDoResultadoParaTela>();
  for (const item of resultado.itens) {
    if (!porId.has(item.questaoId)) porId.set(item.questaoId, item);
  }
  const linhas = questoes.map((questao, indice) => ({
    numero: indice + 1,
    questao,
    item: porId.get(questao.questaoId) ?? null,
  }));
  const conhecidas = new Set(questoes.map((questao) => questao.questaoId));
  const semQuestao = [...porId.keys()].filter((id) => !conhecidas.has(id)).length;
  return { linhas, divergente: semQuestao > 0 || porId.size !== questoes.length };
}

export type FiltroDaRevisao = 'todas' | 'erradas';

export function estadoDaLinha(linha: LinhaDaRevisao): EstadoDaQuestao | null {
  return linha.item !== null && !('indisponivel' in linha.item) ? linha.item.estado : null;
}

/** "Todas" ou só as que o aluno errou OU deixou em branco. Devolve as posições (índices em `linhas`), na ordem da prova. */
export function filtrar(linhas: readonly LinhaDaRevisao[], filtro: FiltroDaRevisao): number[] {
  const indices: number[] = [];
  linhas.forEach((linha, indice) => {
    if (filtro === 'todas') {
      indices.push(indice);
      return;
    }
    const estado = estadoDaLinha(linha);
    if (estado === 'errada' || estado === 'emBranco') indices.push(indice);
  });
  return indices;
}
