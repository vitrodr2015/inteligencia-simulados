import { describe, expect, it } from 'vitest';
import { lerCor, razaoDeContraste } from '../estilos/contraste';

// Contraste WCAG dos tokens de cor (D290). Lê o arquivo de tokens e confere a TABELA de pares realmente usados.
const arquivos = import.meta.glob('/src/estilos/tokens.css', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const tokensCss = arquivos['/src/estilos/tokens.css'] ?? '';

/** As variáveis `--cor-*` declaradas (valor #rrggbb). */
export function lerTokensDeCor(css: string): Record<string, string> {
  const cores: Record<string, string> = {};
  for (const m of css.matchAll(/(--cor-[a-z-]+)\s*:\s*([^;]+);/g)) cores[m[1]!] = m[2]!.trim();
  return cores;
}

type Par = { nome: string; texto: string; fundo: string; minimo: number };
const TEXTO = 4.5;
const INTERFACE = 3;

/** TODO par de cores usado de verdade (texto sobre fundo = 4,5:1; anel de foco e bordas de campo = 3:1). Cor nova entra aqui ou o teste cai. */
export const PARES: readonly Par[] = [
  { nome: 'texto no fundo', texto: '--cor-texto', fundo: '--cor-fundo', minimo: TEXTO },
  { nome: 'texto no fundo suave', texto: '--cor-texto', fundo: '--cor-fundo-suave', minimo: TEXTO },
  {
    nome: 'texto secundário no fundo',
    texto: '--cor-texto-secundario',
    fundo: '--cor-fundo',
    minimo: TEXTO,
  },
  {
    nome: 'texto secundário no fundo suave',
    texto: '--cor-texto-secundario',
    fundo: '--cor-fundo-suave',
    minimo: TEXTO,
  },
  { nome: 'link no fundo', texto: '--cor-link', fundo: '--cor-fundo', minimo: TEXTO },
  { nome: 'link no fundo suave', texto: '--cor-link', fundo: '--cor-fundo-suave', minimo: TEXTO },
  {
    nome: 'link do cabeçalho no cabeçalho',
    texto: '--cor-link-no-cabecalho',
    fundo: '--cor-primaria',
    minimo: TEXTO,
  },
  {
    nome: 'marca no cabeçalho',
    texto: '--cor-sobre-primaria',
    fundo: '--cor-primaria',
    minimo: TEXTO,
  },
  {
    nome: 'botão secundário (texto)',
    texto: '--cor-primaria',
    fundo: '--cor-fundo',
    minimo: TEXTO,
  },
  {
    nome: 'botão secundário (texto, hover)',
    texto: '--cor-primaria',
    fundo: '--cor-fundo-suave',
    minimo: TEXTO,
  },
  {
    nome: 'botão secundário (borda)',
    texto: '--cor-borda-forte',
    fundo: '--cor-fundo',
    minimo: INTERFACE,
  },
  { nome: 'campo (borda)', texto: '--cor-borda-forte', fundo: '--cor-fundo', minimo: INTERFACE },
  {
    nome: 'botão desabilitado (texto)',
    texto: '--cor-desabilitado-texto',
    fundo: '--cor-desabilitado-fundo',
    minimo: TEXTO,
  },
  {
    nome: 'botão perigo (texto)',
    texto: '--cor-sobre-perigo',
    fundo: '--cor-perigo',
    minimo: TEXTO,
  },
  { nome: 'anel de foco no fundo', texto: '--cor-foco', fundo: '--cor-fundo', minimo: INTERFACE },
  {
    nome: 'anel de foco no fundo suave',
    texto: '--cor-foco',
    fundo: '--cor-fundo-suave',
    minimo: INTERFACE,
  },
  {
    nome: 'anel de foco no cabeçalho',
    texto: '--cor-foco-no-escuro',
    fundo: '--cor-primaria',
    minimo: INTERFACE,
  },
  {
    nome: 'bolinha da marca no cabeçalho',
    texto: '--cor-destaque',
    fundo: '--cor-primaria',
    minimo: INTERFACE,
  },
  { nome: 'item ativo do menu', texto: '--cor-texto', fundo: '--cor-destaque', minimo: TEXTO },
  { nome: 'menu flutuante', texto: '--cor-sobre-primaria', fundo: '--cor-texto', minimo: TEXTO },
  {
    nome: 'anel de foco no menu flutuante',
    texto: '--cor-foco-no-escuro',
    fundo: '--cor-texto',
    minimo: INTERFACE,
  },
  {
    nome: 'canhoto do ingresso',
    texto: '--cor-primaria',
    fundo: '--cor-fundo-destaque',
    minimo: TEXTO,
  },
  { nome: 'cronômetro da prova', texto: '--cor-destaque', fundo: '--cor-primaria', minimo: TEXTO },
  {
    nome: 'canhoto âmbar do ingresso',
    texto: '--cor-texto-ambar',
    fundo: '--cor-fundo-ambar',
    minimo: TEXTO,
  },
  { nome: 'erro no fundo', texto: '--cor-erro', fundo: '--cor-fundo', minimo: TEXTO },
  { nome: 'erro no fundo suave', texto: '--cor-erro', fundo: '--cor-fundo-suave', minimo: TEXTO },
  { nome: 'sucesso no fundo', texto: '--cor-sucesso', fundo: '--cor-fundo', minimo: TEXTO },
  {
    nome: 'sucesso no fundo suave',
    texto: '--cor-sucesso',
    fundo: '--cor-fundo-suave',
    minimo: TEXTO,
  },
  { nome: 'aviso (texto)', texto: '--cor-aviso-texto', fundo: '--cor-aviso-fundo', minimo: TEXTO },
  {
    nome: 'aviso (borda)',
    texto: '--cor-aviso-borda',
    fundo: '--cor-aviso-fundo',
    minimo: INTERFACE,
  },
];

/** Função pura: os pares que não chegam ao mínimo, ou que usam um token inexistente. */
export function paresReprovados(cores: Record<string, string>, pares: readonly Par[]): string[] {
  const ruins: string[] = [];
  for (const p of pares) {
    const texto = cores[p.texto];
    const fundo = cores[p.fundo];
    if (texto === undefined || fundo === undefined) {
      ruins.push(`${p.nome}: token inexistente`);
      continue;
    }
    const razao = razaoDeContraste(texto, fundo);
    if (razao < p.minimo) ruins.push(`${p.nome}: ${razao.toFixed(2)}:1 < ${p.minimo}:1`);
  }
  return ruins;
}

/** Função pura: tokens de cor que nenhum par usa (cor fora da tabela). */
export function tokensForaDaTabela(cores: Record<string, string>, pares: readonly Par[]): string[] {
  const usados = new Set(pares.flatMap((p) => [p.texto, p.fundo]));
  return Object.keys(cores).filter((t) => !usados.has(t));
}

describe('razaoDeContraste (função pura)', () => {
  it('deve_dar_21_para_preto_sobre_branco', () => {
    expect(razaoDeContraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
  it('deve_dar_1_para_cores_iguais', () => {
    expect(razaoDeContraste('#336699', '#336699')).toBeCloseTo(1, 5);
  });
  it('deve_ser_simetrica_quando_trocada_a_ordem', () => {
    expect(razaoDeContraste('#0b1f3a', '#ffffff')).toBeCloseTo(
      razaoDeContraste('#ffffff', '#0b1f3a'),
      10,
    );
  });
  it('deve_reproduzir_o_defeito_do_navegador_real_quando_o_azul_padrao_fica_sobre_o_cabecalho', () => {
    // 8b: rgb(0,0,238) sobre #0b1f3a media ~1,76:1.
    expect(razaoDeContraste('#0000ee', '#0b1f3a')).toBeCloseTo(1.76, 1);
  });
  it('deve_lancar_erro_quando_a_cor_nao_e_hexadecimal_de_6_digitos', () => {
    expect(() => lerCor('rgb(0,0,0)')).toThrow();
    expect(() => lerCor('#fff')).toThrow();
  });
});

describe('tokens de cor (D290)', () => {
  const cores = lerTokensDeCor(tokensCss);

  it('deve_ler_os_tokens_de_cor_do_arquivo', () => {
    expect(Object.keys(cores).length).toBeGreaterThan(10);
    for (const valor of Object.values(cores)) expect(valor).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('deve_ter_contraste_minimo_em_todos_os_pares_da_tabela', () => {
    expect(paresReprovados(cores, PARES)).toEqual([]);
  });

  it('deve_ter_todo_token_de_cor_em_pelo_menos_um_par_da_tabela', () => {
    expect(tokensForaDaTabela(cores, PARES)).toEqual([]);
  });

  it('deve_apontar_o_par_ruim_e_o_token_fora_da_tabela_quando_as_amostras_os_tem', () => {
    const falsas = { ...cores, '--cor-link-no-cabecalho': '#0000ee', '--cor-nova': '#123456' };
    expect(paresReprovados(falsas, PARES).join('\n')).toContain('link do cabeçalho');
    expect(tokensForaDaTabela(falsas, PARES)).toEqual(['--cor-nova']);
  });

  it('deve_manter_a_cor_primaria_igual_ao_theme_color_do_manifesto', () => {
    expect(cores['--cor-primaria']).toBe('#4f2db8');
  });
});
