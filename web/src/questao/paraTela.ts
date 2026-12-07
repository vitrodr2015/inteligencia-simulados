import type { components } from '../api/schema';

type QuestaoDaTentativa = components['schemas']['QuestaoDaTentativaResponse'];

export interface AlternativaParaTela {
  readonly letra: string;
  readonly texto: string;
}

/**
 * O que a tela da prova sabe de uma questão (D252). Montado por LISTA BRANCA: só estes campos são copiados; qualquer outro
 * campo da resposta (um `gabarito`, uma `explicacao`, um `correta` que o servidor mandasse por engano) é IGNORADO e nunca
 * chega a um componente.
 */
export interface QuestaoParaTela {
  readonly ordem: number;
  readonly questaoId: string;
  readonly enunciado: string;
  readonly textoApoio: string | null;
  readonly imagemUrl: string | null;
  readonly alternativas: readonly AlternativaParaTela[];
}

const texto = (valor: unknown): string => (typeof valor === 'string' ? valor : '');
const textoOuNulo = (valor: unknown): string | null =>
  typeof valor === 'string' && valor !== '' ? valor : null;

export function paraTela(questao: QuestaoDaTentativa): QuestaoParaTela {
  const alternativas: unknown = questao.alternativas;
  return {
    ordem: typeof questao.ordem === 'number' ? questao.ordem : 0,
    questaoId: texto(questao.questaoId),
    enunciado: texto(questao.enunciado),
    textoApoio: textoOuNulo(questao.textoApoio),
    imagemUrl: textoOuNulo(questao.imagemUrl),
    alternativas: Array.isArray(alternativas)
      ? alternativas.map((alternativa: unknown) => {
          const { letra, texto: conteudo } = (alternativa ?? {}) as Record<string, unknown>;
          return { letra: texto(letra), texto: texto(conteudo) };
        })
      : [],
  };
}
