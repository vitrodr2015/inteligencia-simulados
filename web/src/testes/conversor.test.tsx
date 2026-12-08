import { render } from '@testing-library/react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { analisar, LIMITE_DE_PROFUNDIDADE, type No, type TagDeMarcacao } from '../texto/conversor';
import { NosDeTexto, Texto } from '../texto/Texto';

// Conversor das seis marcas (D250). Conteúdo FICTÍCIO. O texto da API é tratado como HOSTIL.

const T = (valor: string): No => ({ tipo: 'texto', valor });
const BR: No = { tipo: 'br' };
const el =
  (tipo: TagDeMarcacao) =>
  (...filhos: No[]): No => ({ tipo, filhos });
const b = el('b');
const u = el('u');
const i = el('i');
const sup = el('sup');
const sub = el('sub');

const ELEMENTOS_PERMITIDOS = new Set(['b', 'u', 'i', 'sup', 'sub', 'br']);

/** INVARIANTE DE DOM: dentro do texto renderizado só existem as seis tags, e NENHUMA tem atributo. */
function conferirInvariante(raizDoTexto: Element) {
  for (const elemento of raizDoTexto.querySelectorAll('*')) {
    expect(ELEMENTOS_PERMITIDOS.has(elemento.tagName.toLowerCase())).toBe(true);
    expect(elemento.attributes.length).toBe(0);
  }
}

/** Lê o DOM renderizado de volta para a mesma notação da árvore. */
function domParaArvore(pai: Node): No[] {
  const nos: No[] = [];
  for (const filho of pai.childNodes) {
    if (filho.nodeType === 3) nos.push(T(filho.textContent ?? ''));
    else if ((filho as Element).tagName.toLowerCase() === 'br') nos.push(BR);
    else {
      nos.push({
        tipo: (filho as Element).tagName.toLowerCase() as TagDeMarcacao,
        filhos: domParaArvore(filho),
      });
    }
  }
  return nos;
}

function textoDaArvore(nos: readonly No[]): string {
  return nos
    .map((no) =>
      no.tipo === 'texto' ? no.valor : no.tipo === 'br' ? '' : textoDaArvore(no.filhos),
    )
    .join('');
}

function profundidade(nos: readonly No[]): number {
  return Math.max(
    0,
    ...nos.map((no) => (no.tipo === 'texto' || no.tipo === 'br' ? 0 : 1 + profundidade(no.filhos))),
  );
}

function renderizar(texto: string) {
  const resultado = render(<Texto texto={texto} />);
  const raiz = resultado.container.firstElementChild as HTMLElement;
  return { ...resultado, raiz };
}

interface Caso {
  nome: string;
  entrada: string;
  arvore: No[];
}

const CASOS: Caso[] = [
  // --- marcas válidas
  { nome: 'texto com negrito', entrada: 'a <b>b</b> c', arvore: [T('a '), b(T('b')), T(' c')] },
  { nome: 'sublinhado', entrada: '<u>x</u>', arvore: [u(T('x'))] },
  { nome: 'itálico', entrada: '<i>x</i>', arvore: [i(T('x'))] },
  { nome: 'índice inferior', entrada: 'H<sub>2</sub>O', arvore: [T('H'), sub(T('2')), T('O')] },
  { nome: 'índice superior', entrada: 'x<sup>2</sup>', arvore: [T('x'), sup(T('2'))] },
  { nome: 'aninhamento de duas marcas', entrada: '<b><i>x</i></b>', arvore: [b(i(T('x')))] },
  {
    nome: 'aninhamento sup dentro de sub',
    entrada: '<sup><sub>x</sub></sup>',
    arvore: [sup(sub(T('x')))],
  },
  { nome: 'mesma marca aninhada', entrada: '<b><b>x</b></b>', arvore: [b(b(T('x')))] },
  {
    nome: 'as cinco marcas aninhadas',
    entrada: '<b><u><i><sup><sub>x</sub></sup></i></u></b>',
    arvore: [b(u(i(sup(sub(T('x'))))))],
  },
  {
    nome: 'marcas em sequência',
    entrada: '<sup>a</sup><sub>b</sub>',
    arvore: [sup(T('a')), sub(T('b'))],
  },
  { nome: 'elemento vazio', entrada: '<b></b>', arvore: [b()] },
  {
    nome: 'quebras <br> nos pontos certos',
    entrada: 'a<br>b<br><br>c',
    arvore: [T('a'), BR, T('b'), BR, BR, T('c')],
  },
  { nome: '<br> sozinho', entrada: '<br>', arvore: [BR] },
  // --- quebra de linha do texto (o servidor aceita \n; pre-line a mostra)
  { nome: 'quebra de linha preservada no texto', entrada: 'a\nb', arvore: [T('a\nb')] },
  // --- fechamento e abertura que não casam: literal só no pedaço ruim
  { nome: 'marca sem fechar é fechada no fim', entrada: '<b>x', arvore: [b(T('x'))] },
  { nome: 'fechamento sem abertura é literal', entrada: 'x</b>', arvore: [T('x</b>')] },
  {
    nome: 'fechamento cruzado não é "corrigido"',
    entrada: '<b><i>x</b></i>',
    arvore: [b(i(T('x</b>')))],
  },
  { nome: 'fechamento cruzado com u e b', entrada: '<b><u>x</b></u>', arvore: [b(u(T('x</b>')))] },
  { nome: 'fechamento de outra marca é literal', entrada: '<i>x</b>', arvore: [i(T('x</b>'))] },
  {
    nome: 'fechamento a mais depois de fechar',
    entrada: '<b>x</b></b>',
    arvore: [b(T('x')), T('</b>')],
  },
  { nome: 'fechamento antes da abertura', entrada: '</b><b>x</b>', arvore: [T('</b>'), b(T('x'))] },
  { nome: 'fechamento com espaço não é o token', entrada: '<b>x</b >', arvore: [b(T('x</b >'))] },
  // --- só minúsculas, sem atributos, <br> sem barra
  { nome: 'maiúsculas são literais', entrada: '<B>x</B>', arvore: [T('<B>x</B>')] },
  { nome: '<Br> é literal', entrada: '<Br>', arvore: [T('<Br>')] },
  { nome: 'atributo class', entrada: '<b class="x">y</b>', arvore: [T('<b class="x">y</b>')] },
  {
    nome: 'atributo de evento',
    entrada: '<b onclick=alert(1)>x</b>',
    arvore: [T('<b onclick=alert(1)>x</b>')],
  },
  { nome: '<br/> é literal', entrada: '<br/>', arvore: [T('<br/>')] },
  { nome: '<br /> é literal', entrada: '<br />', arvore: [T('<br />')] },
  { nome: '</br> é literal', entrada: '</br>', arvore: [T('</br>')] },
  { nome: 'espaço depois do < é literal', entrada: '< b>x</ b>', arvore: [T('< b>x</ b>')] },
  {
    nome: 'nome parecido (<super>) é literal',
    entrada: '<super>x</super>',
    arvore: [T('<super>x</super>')],
  },
  {
    nome: 'nome parecido (<bold>) é literal',
    entrada: '<bold>x</bold>',
    arvore: [T('<bold>x</bold>')],
  },
  { nome: '<u/> é literal', entrada: '<u/>', arvore: [T('<u/>')] },
  // --- vetores de XSS conhecidos: tudo vira texto visível
  {
    nome: 'script',
    entrada: '<script>alert(1)</script>',
    arvore: [T('<script>alert(1)</script>')],
  },
  {
    nome: 'img com onerror',
    entrada: '<img src=x onerror=alert(1)>',
    arvore: [T('<img src=x onerror=alert(1)>')],
  },
  {
    nome: 'link javascript:',
    entrada: '<a href="javascript:alert(1)">x</a>',
    arvore: [T('<a href="javascript:alert(1)">x</a>')],
  },
  { nome: 'iframe', entrada: '<iframe src=x></iframe>', arvore: [T('<iframe src=x></iframe>')] },
  {
    nome: 'svg com onload',
    entrada: '<svg onload=alert(1)>',
    arvore: [T('<svg onload=alert(1)>')],
  },
  {
    nome: 'style',
    entrada: '<style>*{display:none}</style>',
    arvore: [T('<style>*{display:none}</style>')],
  },
  // --- entidades: só &lt; &gt; &amp;, decodificadas UMA vez e como texto
  { nome: '&lt;script&gt; mostra o texto', entrada: '&lt;script&gt;', arvore: [T('<script>')] },
  { nome: '&lt;b&gt; vira texto, nunca marca', entrada: '&lt;b&gt;', arvore: [T('<b>')] },
  {
    nome: 'entidade dentro de marca',
    entrada: '<b>&lt;i&gt;x&lt;/i&gt;</b>',
    arvore: [b(T('<i>x</i>'))],
  },
  { nome: 'decodifica uma vez só (&amp;lt;)', entrada: '&amp;lt;', arvore: [T('&lt;')] },
  { nome: '&amp;amp; vira &amp;', entrada: '&amp;amp;', arvore: [T('&amp;')] },
  {
    nome: 'comparação com entidades',
    entrada: '<b>1 &lt; 2 &amp;&amp; 3 &gt; 2</b>',
    arvore: [b(T('1 < 2 && 3 > 2'))],
  },
  { nome: '&#60; é literal', entrada: '&#60;', arvore: [T('&#60;')] },
  { nome: '&quot; é literal', entrada: '&quot;', arvore: [T('&quot;')] },
  { nome: '&nbsp; é literal', entrada: '&nbsp;', arvore: [T('&nbsp;')] },
  { nome: '& solto é literal', entrada: 'a & b', arvore: [T('a & b')] },
  { nome: '&amp sem ponto e vírgula é literal', entrada: '&amp', arvore: [T('&amp')] },
  { nome: '&lt sem ponto e vírgula é literal', entrada: '&lt', arvore: [T('&lt')] },
  // --- bordas de < e >
  {
    nome: '<< e >> em volta de uma marca',
    entrada: '<<b>x</b>>',
    arvore: [T('<'), b(T('x')), T('>')],
  },
  { nome: '< no fim', entrada: 'a <', arvore: [T('a <')] },
  { nome: 'marca truncada <b', entrada: '<b', arvore: [T('<b')] },
  { nome: '</ no fim', entrada: '</', arvore: [T('</')] },
  { nome: '< sozinho', entrada: '<', arvore: [T('<')] },
  { nome: '> solto', entrada: 'a > b', arvore: [T('a > b')] },
  // --- unicode e caracteres estranhos
  {
    nome: 'sinais de largura total não são marca',
    entrada: '＜b＞x＜/b＞',
    arvore: [T('＜b＞x＜/b＞')],
  },
  { nome: 'caractere nulo dentro da marca', entrada: '<b\u0000>x', arvore: [T('<b\u0000>x')] },
  { nome: 'quebra de linha dentro da marca', entrada: '<b\n>x', arvore: [T('<b\n>x')] },
  { nome: 'acentos, emoji e marca', entrada: 'ç ã 😀 <b>é</b>', arvore: [T('ç ã 😀 '), b(T('é'))] },
  // --- vazio
  { nome: 'texto vazio', entrada: '', arvore: [] },
  { nome: 'só espaços (fica como texto, sem marca)', entrada: '   ', arvore: [T('   ')] },
];

describe('conversor das seis marcas: tabela de casos (árvore e DOM)', () => {
  it('deve ter mais de 40 casos', () => {
    expect(CASOS.length).toBeGreaterThan(40);
  });

  for (const caso of CASOS) {
    it(`deve converter: ${caso.nome}`, () => {
      const arvore = analisar(caso.entrada);
      expect(arvore).toEqual(caso.arvore);

      // E o DOM renderizado é a mesma árvore, só com as seis tags e sem nenhum atributo.
      const { raiz } = renderizar(caso.entrada);
      expect(domParaArvore(raiz)).toEqual(caso.arvore);
      expect(raiz.textContent).toBe(textoDaArvore(caso.arvore));
      conferirInvariante(raiz);
    });
  }
});

describe('conversor: limites e desempenho', () => {
  it('deve cortar o aninhamento em 16 níveis e terminar rápido (10 mil <b> abertos)', () => {
    const entrada = `${'<b>'.repeat(10_000)}x${'</b>'.repeat(10_000)}`;
    const inicio = performance.now();

    const arvore = analisar(entrada);

    expect(profundidade(arvore)).toBe(LIMITE_DE_PROFUNDIDADE);
    expect(LIMITE_DE_PROFUNDIDADE).toBe(16);
    expect(performance.now() - inicio).toBeLessThan(2000);
    // Nada se perde: as aberturas além do limite e os fechamentos que sobram aparecem como texto.
    expect(textoDaArvore(arvore)).toBe(
      `${'<b>'.repeat(10_000 - 16)}x${'</b>'.repeat(10_000 - 16)}`,
    );
  });

  it('deve renderizar o aninhamento cortado sem estourar a pilha', () => {
    const { raiz } = renderizar(`${'<i>'.repeat(10_000)}fim`);

    expect(raiz.querySelectorAll('i')).toHaveLength(16);
    conferirInvariante(raiz);
  });

  it('deve tratar 10 mil caracteres de texto em tempo linear', () => {
    const entrada = 'a'.repeat(10_000);
    const inicio = performance.now();

    const arvore = analisar(entrada);

    expect(arvore).toEqual([T(entrada)]);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });

  it('deve tratar 10 mil sinais < seguidos sem travar (nenhum retrocesso)', () => {
    const entrada = '<'.repeat(10_000);
    const inicio = performance.now();

    expect(analisar(entrada)).toEqual([T(entrada)]);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });

  it('deve tratar 10 mil & seguidos e 10 mil entidades sem travar', () => {
    const inicio = performance.now();

    expect(analisar('&'.repeat(10_000))).toEqual([T('&'.repeat(10_000))]);
    expect(analisar('&lt;'.repeat(10_000))).toEqual([T('<'.repeat(10_000))]);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });

  it('deve tratar 10 mil <br> sem travar', () => {
    const arvore = analisar('<br>'.repeat(10_000));

    expect(arvore).toHaveLength(10_000);
    expect(arvore.every((no) => no.tipo === 'br')).toBe(true);
  });
});

describe('mapa fechado de seis componentes', () => {
  it('deve não criar elemento nenhum para um nó de tipo desconhecido (defesa em profundidade)', () => {
    const hostis = [
      { tipo: 'script', filhos: [T('alert(1)')] },
      { tipo: 'img', filhos: [] },
      { tipo: 'a', filhos: [T('x')] },
      { tipo: 'constructor', filhos: [] },
      { tipo: '__proto__', filhos: [] },
      { tipo: 'toString', filhos: [] },
      { tipo: 'iframe', filhos: [] },
    ] as unknown as No[];

    const { container } = render(
      <div>
        <NosDeTexto nos={hostis} />
      </div>,
    );
    const raiz = container.firstElementChild as HTMLElement;

    expect(raiz.children).toHaveLength(0);
    expect(raiz.textContent).toBe('');
  });

  it('deve renderizar os nós conhecidos e ignorar só o hostil no meio', () => {
    const nos = [T('a'), { tipo: 'script', filhos: [T('x')] }, b(T('b'))] as unknown as No[];

    const { container } = render(
      <div>
        <NosDeTexto nos={nos} />
      </div>,
    );
    const raiz = container.firstElementChild as HTMLElement;

    expect(raiz.textContent).toBe('ab');
    expect(raiz.querySelectorAll('b')).toHaveLength(1);
    conferirInvariante(raiz);
  });
});

// Gerador pseudoaleatório SEMEADO e próprio (mulberry32): sem biblioteca, e a mesma sequência em toda execução.
function mulberry32(semente: number) {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PEDACOS = [
  '<',
  '>',
  '&',
  'b',
  '/',
  ' ',
  ' ',
  'script',
  '=',
  '"',
  "'",
  'é',
  '😀',
  '\n',
  '\u0000',
  '＜',
  '＞',
  'onerror',
  'alert(1)',
  'class',
  'x',
  'img',
  'src',
  'javascript:',
  'u',
  'i',
  'sup',
  'sub',
  'br',
  '<b>',
  '</b>',
  '<u>',
  '</u>',
  '<i>',
  '</i>',
  '<sup>',
  '</sup>',
  '<sub>',
  '</sub>',
  '<br>',
  '&lt;',
  '&gt;',
  '&amp;',
  '&amp',
  '&#60;',
  '&quot;',
  '<B>',
  '<br/>',
  '</',
];
const SEMENTE = 20261207;
const ENTRADAS = 2000;
const TOKENS_QUE_NAO_PODEM_SOBRAR = ['<b>', '<u>', '<i>', '<sup>', '<sub>', '<br>'];

function gerarEntradas(): string[] {
  const aleatorio = mulberry32(SEMENTE);
  return Array.from({ length: ENTRADAS }, () => {
    const tamanho = Math.floor(aleatorio() * 60);
    let texto = '';
    for (let n = 0; n < tamanho; n++) {
      texto += PEDACOS[Math.floor(aleatorio() * PEDACOS.length)];
    }
    return texto;
  });
}

describe(`teste de propriedade (semente ${SEMENTE}, ${ENTRADAS} entradas)`, () => {
  const entradas = gerarEntradas();

  it('deve ser reproduzível: a mesma semente gera as mesmas entradas', () => {
    expect(gerarEntradas()).toEqual(entradas);
    expect(entradas).toHaveLength(ENTRADAS);
    expect(new Set(entradas).size).toBeGreaterThan(ENTRADAS * 0.9);
  });

  it('deve nunca lançar erro e terminar dentro de um limite generoso (só a análise)', () => {
    const inicio = performance.now();

    for (const entrada of entradas) expect(() => analisar(entrada)).not.toThrow();

    expect(performance.now() - inicio).toBeLessThan(2000);
  });

  it('deve manter a invariante de DOM em todas as entradas (só as seis tags, nenhum atributo) e terminar no tempo', () => {
    const recipiente = document.createElement('div');
    document.body.append(recipiente);
    const raiz = createRoot(recipiente);
    const inicio = performance.now();

    for (const entrada of entradas) {
      flushSync(() => raiz.render(<Texto texto={entrada} />));
      const texto = recipiente.firstElementChild as Element;
      conferirInvariante(texto);
      expect(profundidade(domParaArvore(texto))).toBeLessThanOrEqual(LIMITE_DE_PROFUNDIDADE);
    }

    expect(performance.now() - inicio).toBeLessThan(20_000);
    raiz.unmount();
    recipiente.remove();
  });

  it('deve não deixar sobrar no texto visível nenhuma abertura nem <br> válidos que não sejam entidade (entradas sem entidade e com poucas aberturas)', () => {
    const aplicaveis = entradas.filter(
      (entrada) =>
        !entrada.includes('&') &&
        (entrada.match(/<(b|u|i|sup|sub)>/g) ?? []).length <= LIMITE_DE_PROFUNDIDADE,
    );
    expect(aplicaveis.length).toBeGreaterThan(100); // o filtro não pode esvaziar o teste

    for (const entrada of aplicaveis) {
      const visivel = textoDaArvore(analisar(entrada));
      for (const token of TOKENS_QUE_NAO_PODEM_SOBRAR) expect(visivel).not.toContain(token);
    }
  });

  it('deve nunca esconder texto: sem marca válida e sem &, o texto visível é a própria entrada', () => {
    const semMarca = entradas.filter(
      (entrada) => !entrada.includes('&') && !/<\/?(b|u|i|sup|sub)>|<br>/.test(entrada),
    );
    expect(semMarca.length).toBeGreaterThan(50);

    for (const entrada of semMarca) {
      expect(analisar(entrada)).toEqual(entrada === '' ? [] : [T(entrada)]);
    }
  });

  it('deve decodificar só as três entidades: o visível nunca ganha marca por causa de uma entidade', () => {
    for (const entrada of entradas) {
      const arvore = analisar(entrada);
      // Os elementos da árvore vêm só de tokens crus: a quantidade deles não pode passar da quantidade de tokens na entrada.
      const elementos = JSON.stringify(arvore).match(/"tipo":"(b|u|i|sup|sub|br)"/g)?.length ?? 0;
      const tokens = entrada.match(/<(b|u|i|sup|sub|br)>/g)?.length ?? 0;
      expect(elementos).toBeLessThanOrEqual(tokens);
    }
  });
});
