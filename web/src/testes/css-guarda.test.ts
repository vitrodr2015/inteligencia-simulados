import { describe, expect, it } from 'vitest';

// Guarda do CSS (D290, CLAUDE.md seção 13): cores só nos tokens, foco sempre visível, alvo mínimo pelos tokens, sem estilo inline.
const css = import.meta.glob('/src/**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const tsx = import.meta.glob(['/src/**/*.tsx', '!/src/testes/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const TOKENS = '/src/estilos/tokens.css';
const semComentarios = (texto: string) => texto.replace(/\/\*[\s\S]*?\*\//g, '');

/** Cores literais (#rgb, rgb(), hsl()) fora do arquivo de tokens. */
export function coresLiteraisForaDosTokens(arquivos: Record<string, string>): string[] {
  const achados: string[] = [];
  for (const [arquivo, texto] of Object.entries(arquivos)) {
    if (arquivo === TOKENS) continue;
    const limpo = semComentarios(texto);
    for (const m of limpo.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g))
      achados.push(`${arquivo}: ${m[0]}`);
  }
  return achados;
}

/** Blocos com `outline: none` ou `outline: 0` sem outro marcador de foco (box-shadow). */
export function outlineSemSubstituto(arquivos: Record<string, string>): string[] {
  const achados: string[] = [];
  for (const [arquivo, texto] of Object.entries(arquivos)) {
    for (const bloco of semComentarios(texto).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const corpo = bloco[2]!;
      if (/outline\s*:\s*(none|0)\b/i.test(corpo) && !/box-shadow\s*:/i.test(corpo)) {
        achados.push(`${arquivo}: ${bloco[1]!.trim()}`);
      }
    }
  }
  return achados;
}

/** Medidas de alvo escritas à mão (2.75rem ou 44px) fora dos tokens: o alvo mínimo vem de var(--alvo-minimo). */
export function alvoMinimoEscritoAMao(arquivos: Record<string, string>): string[] {
  const achados: string[] = [];
  for (const [arquivo, texto] of Object.entries(arquivos)) {
    if (arquivo === TOKENS) continue;
    for (const m of semComentarios(texto).matchAll(
      /\b(?:min-height|min-width)\s*:\s*(?:2\.75rem|44px)/g,
    )) {
      achados.push(`${arquivo}: ${m[0]}`);
    }
  }
  return achados;
}

/** Atributo style={...} nos componentes (a CSP bloqueia estilo inline). */
export function estiloInline(arquivos: Record<string, string>): string[] {
  return Object.entries(arquivos)
    .filter(([, texto]) => /\bstyle\s*=\s*\{/.test(texto) || /<style[\s>]/.test(texto))
    .map(([arquivo]) => arquivo);
}

describe('guarda do CSS', () => {
  it('deve_ler_os_arquivos_de_css_do_app', () => {
    expect(Object.keys(css)).toContain(TOKENS);
    expect(Object.keys(css).length).toBeGreaterThanOrEqual(9);
  });

  it('deve_ter_cores_literais_so_no_arquivo_de_tokens', () => {
    expect(coresLiteraisForaDosTokens(css)).toEqual([]);
  });

  it('deve_apontar_cor_literal_quando_a_amostra_a_tem', () => {
    const falso = {
      '/src/x.module.css':
        '.a { color: #fff; background: rgb(0,0,0); border: 1px solid hsl(1,2%,3%); }',
    };
    expect(coresLiteraisForaDosTokens(falso)).toHaveLength(3);
    expect(coresLiteraisForaDosTokens({ [TOKENS]: ':root{--cor-a:#fff}' })).toEqual([]);
    expect(
      coresLiteraisForaDosTokens({ '/src/y.css': '/* #fff */ .a{color:var(--cor-texto)}' }),
    ).toEqual([]);
  });

  it('deve_ter_foco_visivel_sem_outline_none_sozinho', () => {
    expect(outlineSemSubstituto(css)).toEqual([]);
  });

  it('deve_apontar_outline_none_e_outline_0_quando_a_amostra_os_tem', () => {
    expect(outlineSemSubstituto({ '/a.css': 'button:focus { outline: none; }' })).toHaveLength(1);
    expect(outlineSemSubstituto({ '/a.css': 'a:focus{outline:0}' })).toHaveLength(1);
    expect(
      outlineSemSubstituto({
        '/a.css': 'a:focus{outline:none; box-shadow: 0 0 0 3px var(--cor-foco)}',
      }),
    ).toEqual([]);
  });

  it('deve_ter_o_alvo_minimo_so_pelo_token_e_o_token_valer_44px_ou_mais', () => {
    expect(alvoMinimoEscritoAMao(css)).toEqual([]);
    const tokens = css[TOKENS] ?? '';
    const valor = /--alvo-minimo\s*:\s*([\d.]+)rem/.exec(tokens);
    expect(valor).not.toBeNull();
    expect(Number(valor![1]) * 16).toBeGreaterThanOrEqual(44);
  });

  it('deve_apontar_alvo_escrito_a_mao_quando_a_amostra_o_tem', () => {
    expect(alvoMinimoEscritoAMao({ '/a.css': 'button{min-height:44px}' })).toHaveLength(1);
  });

  it('deve_aplicar_o_alvo_minimo_nos_botoes_e_nos_itens_do_mapa', () => {
    const base = css['/src/estilos/base.css'] ?? '';
    expect(/button\s*\{[^}]*min-height:\s*var\(--alvo-minimo\)/.test(base)).toBe(true);
    expect(/button\s*\{[^}]*min-width:\s*var\(--alvo-minimo\)/.test(base)).toBe(true);
    const prova = css['/src/tentativa/Prova.module.css'] ?? '';
    expect(/\.itemDoMapa\s*\{[^}]*min-height:\s*var\(--alvo-minimo\)/.test(prova)).toBe(true);
  });

  it('deve_reservar_a_barra_fixa_no_foco_dos_titulos_e_na_ancora', () => {
    const base = semComentarios(css['/src/estilos/base.css'] ?? '');
    expect(/scroll-padding-top:\s*var\(--altura-barra\)/.test(base)).toBe(true);
    expect(/h1[\s\S]*?\{[^}]*scroll-margin-top:\s*calc\(var\(--altura-barra\)/.test(base)).toBe(
      true,
    );
    expect(base).toMatch(/\[tabindex='-1'\]/);
  });

  it('deve_ficar_sem_estilo_inline_nos_componentes', () => {
    expect(estiloInline(tsx)).toEqual([]);
  });

  it('deve_apontar_estilo_inline_quando_a_amostra_o_tem', () => {
    expect(estiloInline({ '/a.tsx': '<div style={{ color: "red" }} />' })).toEqual(['/a.tsx']);
  });
});
