import { describe, expect, it } from 'vitest';

// Guarda de REGRA (CLAUDE.md, seção 13): varre o código-fonte de web/src. Os termos proibidos são montados em pedaços para que
// este arquivo não os contenha por extenso.
const fontes = import.meta.glob(
  ['/src/**/*.{ts,tsx}', '!/src/api/schema.d.ts', '!/src/testes/guarda.test.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
) as Record<string, string>;

const PROIBIDOS: Record<string, string> = {
  html: 'dangerously' + 'SetInnerHTML',
  local: 'local' + 'Storage',
  sessao: 'session' + 'Storage',
  sanitizador: 'DOM' + 'Purify',
  cookie: 'document.' + 'cookie',
  // Texto de questão só vira elemento pelo conversor (D250): nenhuma outra via para HTML cru.
  interno: 'inner' + 'HTML',
  externo: 'outer' + 'HTML',
  adjacente: 'insertAdjacent' + 'HTML',
  escrita: 'document.' + 'write',
  analisador: 'DOM' + 'Parser',
  fragmento: 'createContextual' + 'Fragment',
};

describe('guarda das regras do front', () => {
  it('deve varrer arquivos de verdade (a guarda não pode passar por não ver nada)', () => {
    expect(Object.keys(fontes).length).toBeGreaterThan(5);
    expect(Object.keys(fontes)).toContain('/src/App.tsx');
  });

  for (const [regra, termo] of Object.entries(PROIBIDOS)) {
    it(`deve nao existir ${regra} no codigo-fonte de web/src`, () => {
      const achados = Object.entries(fontes)
        .filter(([, texto]) => texto.includes(termo))
        .map(([arquivo]) => arquivo);

      expect(achados).toEqual([]);
    });
  }

  it('deve nao existir srcdoc (qualquer caixa) no codigo-fonte de web/src', () => {
    const achados = Object.entries(fontes)
      .filter(([, texto]) => texto.toLowerCase().includes('src' + 'doc'))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
  });

  it('deve nada sob a tela da prova importar o tipo do resultado nem chamar /resultado (o gabarito so sai la, na fatia 6)', () => {
    const daProva = Object.entries(fontes).filter(
      ([arquivo]) =>
        arquivo.startsWith('/src/questao/') ||
        arquivo.startsWith('/src/texto/') ||
        arquivo.startsWith('/src/tentativa/') ||
        arquivo === '/src/paginas/Tentativa.tsx',
    );
    expect(daProva.length).toBeGreaterThan(8); // a guarda não pode passar por não ver nada

    const proibidos = ['/resultado', 'ResultadoResponse', 'ItemDoResultadoResponse'];
    const achados = daProva
      .filter(([, texto]) => proibidos.some((termo) => texto.includes(termo)))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
  });

  it('deve nao existir console.* no codigo-fonte do app (nada que receba token ou senha vai ao console)', () => {
    const achados = Object.entries(fontes)
      .filter(([arquivo]) => !arquivo.startsWith('/src/testes/'))
      .filter(([, texto]) => /\bconsole\s*\./.test(texto))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
  });

  it('deve ter todo texto de interface no arquivo unico de textos (nenhum componente com texto solto em portugues)', () => {
    const componentes = Object.entries(fontes).filter(
      ([arquivo]) => arquivo.endsWith('.tsx') && !arquivo.includes('/src/main.tsx'),
    );
    const comTextoSolto = componentes
      .filter(([, texto]) =>
        />\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(\s+[a-záéíóúâêôãõç]+)+[.!?…]?\s*</.test(texto),
      )
      .map(([arquivo]) => arquivo);

    expect(comTextoSolto).toEqual([]);
  });
});
