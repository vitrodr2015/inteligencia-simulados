// CONVERSOR das seis marcas de texto de questão (D250). O texto que chega da API vira uma ÁRVORE pequena, e a árvore vira
// elementos React por um mapa FECHADO de seis componentes (Texto.tsx). Nenhuma string da API vira HTML em momento algum.
//
// O servidor só grava textos com <b> <u> <i> <sup> <sub> <br> exatos, em minúsculas, sem atributos (D12, D32, D98), mas o
// cliente trata a entrada como HOSTIL: um dado antigo, uma importação futura ou um bug do servidor não podem virar marcação.
//
// Algoritmo: UMA varredura por índice, sem expressão regular, sem analisador de HTML do navegador e sem inserção de HTML cru
// (nenhum parser do navegador entra no caminho, então não existe diferença de parser nem mutação). Custo O(n) no texto.

/** As cinco marcas que têm abertura e fechamento. O `<br>` é à parte (não fecha). */
export type TagDeMarcacao = 'b' | 'u' | 'i' | 'sup' | 'sub';

export type No =
  | { readonly tipo: 'texto'; readonly valor: string }
  | { readonly tipo: 'br' }
  | { readonly tipo: TagDeMarcacao; readonly filhos: readonly No[] };

/** Profundidade máxima de elementos abertos ao mesmo tempo; a abertura além disso vira texto literal. */
export const LIMITE_DE_PROFUNDIDADE = 16;

interface Token {
  readonly texto: string;
  readonly papel: 'abre' | 'fecha' | 'br';
  readonly tag: TagDeMarcacao | null;
}

/** Os 11 tokens exatos. Qualquer outra coisa que comece com `<` é texto literal. */
const TOKENS: readonly Token[] = [
  { texto: '<b>', papel: 'abre', tag: 'b' },
  { texto: '</b>', papel: 'fecha', tag: 'b' },
  { texto: '<u>', papel: 'abre', tag: 'u' },
  { texto: '</u>', papel: 'fecha', tag: 'u' },
  { texto: '<i>', papel: 'abre', tag: 'i' },
  { texto: '</i>', papel: 'fecha', tag: 'i' },
  { texto: '<sup>', papel: 'abre', tag: 'sup' },
  { texto: '</sup>', papel: 'fecha', tag: 'sup' },
  { texto: '<sub>', papel: 'abre', tag: 'sub' },
  { texto: '</sub>', papel: 'fecha', tag: 'sub' },
  { texto: '<br>', papel: 'br', tag: null },
];

/** As únicas entidades aceitas (D98), decodificadas UMA vez, como texto. */
const ENTIDADES: readonly (readonly [string, string])[] = [
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&amp;', '&'],
];

interface Quadro {
  readonly tag: TagDeMarcacao | null;
  readonly filhos: No[];
}

function tokenEm(texto: string, indice: number): Token | null {
  for (const token of TOKENS) if (texto.startsWith(token.texto, indice)) return token;
  return null;
}

function entidadeEm(texto: string, indice: number): readonly [string, string] | null {
  for (const entidade of ENTIDADES) if (texto.startsWith(entidade[0], indice)) return entidade;
  return null;
}

/**
 * Converte o texto em árvore. NUNCA lança erro e nunca descarta texto: o que não é um dos 11 tokens exatos (uma tag
 * desconhecida, em maiúsculas, com atributo, `<br/>`, um fechamento que não casa, um `<` solto) fica como TEXTO LITERAL, só no
 * pedaço ruim (D250). Elementos ainda abertos no fim são fechados.
 */
export function analisar(texto: string): No[] {
  const raiz: Quadro = { tag: null, filhos: [] };
  const pilha: Quadro[] = [raiz];
  let pendente = '';

  const topo = (): Quadro => pilha[pilha.length - 1] as Quadro;
  const descarregar = () => {
    if (pendente === '') return;
    topo().filhos.push({ tipo: 'texto', valor: pendente });
    pendente = '';
  };

  let i = 0;
  while (i < texto.length) {
    const caractere = texto[i];

    if (caractere === '<') {
      const token = tokenEm(texto, i);
      if (token === null) {
        pendente += '<'; // `<` que não abre um dos 11 tokens exatos: literal
        i += 1;
        continue;
      }
      if (token.papel === 'br') {
        descarregar();
        topo().filhos.push({ tipo: 'br' });
      } else if (token.papel === 'abre' && token.tag !== null) {
        if (pilha.length - 1 >= LIMITE_DE_PROFUNDIDADE) {
          pendente += token.texto; // fundo demais: literal
        } else {
          descarregar();
          const quadro: Quadro = { tag: token.tag, filhos: [] };
          topo().filhos.push({ tipo: token.tag, filhos: quadro.filhos });
          pilha.push(quadro);
        }
      } else if (pilha.length > 1 && topo().tag === token.tag) {
        descarregar();
        pilha.pop();
      } else {
        pendente += token.texto; // fechamento que não casa com o topo: literal, sem adivinhar nem reordenar
      }
      i += token.texto.length;
      continue;
    }

    if (caractere === '&') {
      const entidade = entidadeEm(texto, i);
      if (entidade !== null) {
        pendente += entidade[1];
        i += entidade[0].length;
        continue;
      }
    }

    pendente += caractere;
    i += 1;
  }

  descarregar();
  return raiz.filhos;
}
