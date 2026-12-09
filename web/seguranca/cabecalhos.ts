import type { ConfiguracaoDeSeguranca } from './origens.ts';
import { montarPoliticaCsp } from './politicaCsp.ts';

// Os cabeçalhos do front em UMA fonte (D284). O `vite preview`, o `dist/_headers` e o trecho do nginx saem daqui; o host (Módulo 17) só
// aplica. HSTS NÃO está aqui: só existe com HTTPS de produção e é documentado nos arquivos gerados, nunca emitido pelo preview.

export type Cabecalhos = Readonly<Record<string, string>>;

/** Os cabeçalhos de segurança, iguais para qualquer caminho. */
export function cabecalhosDeSeguranca(config: ConfiguracaoDeSeguranca): Cabecalhos {
  return {
    'Content-Security-Policy': montarPoliticaCsp(config),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy':
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}

/** `Cache-Control` do que NÃO tem hash no nome ou que precisa revalidar. */
export const SEM_CACHE = 'no-cache';
/** Os arquivos de `assets/` levam o hash do conteúdo no nome: nunca mudam. */
export const IMUTAVEL = 'public, max-age=31536000, immutable';
/** Os ícones não têm hash: um dia basta. */
export const UM_DIA = 'public, max-age=86400';

export interface RegraDeCache {
  readonly tipo: 'exato' | 'prefixo';
  readonly caminho: string;
  readonly valor: string;
}

/**
 * As regras de `Cache-Control`. Tudo que não casa com nenhuma (o `index.html`, o `/` e as rotas do app que o host serve como
 * `index.html`) usa `PADRAO_DE_CACHE`. O `sw.js` da fatia 7b já está aqui: nunca pode ficar preso em cache.
 */
export const REGRAS_DE_CACHE: readonly RegraDeCache[] = [
  { tipo: 'prefixo', caminho: '/assets/', valor: IMUTAVEL },
  // O runtime do Workbox que o sw.js importa (workbox-<hash>.js): o nome muda com o conteúdo.
  { tipo: 'prefixo', caminho: '/workbox-', valor: IMUTAVEL },
  { tipo: 'exato', caminho: '/sw.js', valor: SEM_CACHE },
  { tipo: 'exato', caminho: '/manifest.webmanifest', valor: SEM_CACHE },
  { tipo: 'exato', caminho: '/index.html', valor: SEM_CACHE },
  { tipo: 'exato', caminho: '/favicon.svg', valor: UM_DIA },
  { tipo: 'exato', caminho: '/apple-touch-icon.png', valor: UM_DIA },
  { tipo: 'prefixo', caminho: '/icone-', valor: UM_DIA },
];
export const PADRAO_DE_CACHE = SEM_CACHE;

/** O `Cache-Control` de um caminho (sem consulta). */
export function cacheDoCaminho(caminho: string): string {
  const achada = REGRAS_DE_CACHE.find((regra) =>
    regra.tipo === 'exato' ? caminho === regra.caminho : caminho.startsWith(regra.caminho),
  );
  return achada === undefined ? PADRAO_DE_CACHE : achada.valor;
}

/** Todos os cabeçalhos de uma resposta do front a este caminho. */
export function cabecalhosDoCaminho(config: ConfiguracaoDeSeguranca, caminho: string): Cabecalhos {
  return { ...cabecalhosDeSeguranca(config), 'Cache-Control': cacheDoCaminho(caminho) };
}

const AVISO_DE_GERADO =
  'GERADO por `npm run seguranca:gerar` (e pelo build) a partir de web/seguranca/: NÃO edite à mão.';
const AVISO_DE_HSTS =
  'HSTS (só em produção, com HTTPS; o host aplica, o preview não emite): Strict-Transport-Security: max-age=31536000; includeSubDomains';

/** O arquivo `_headers` (Netlify e Cloudflare Pages). `Cache-Control` só nos caminhos que o exigem (sem sobreposição com `/*`). */
export function gerarArquivoHeaders(config: ConfiguracaoDeSeguranca): string {
  const linhas: string[] = [`# ${AVISO_DE_GERADO}`, `# ${AVISO_DE_HSTS}`, ''];
  linhas.push('/*');
  for (const [nome, valor] of Object.entries(cabecalhosDeSeguranca(config))) {
    linhas.push(`  ${nome}: ${valor}`);
  }
  linhas.push(
    '',
    '# O index.html e as rotas do app servidas como index.html: o padrão do host deve revalidar (Cache-Control: no-cache).',
  );
  for (const regra of REGRAS_DE_CACHE) {
    linhas.push('', regra.tipo === 'prefixo' ? `${regra.caminho}*` : regra.caminho);
    linhas.push(`  Cache-Control: ${regra.valor}`);
  }
  return `${linhas.join('\n')}\n`;
}

/**
 * O trecho do nginx. O `add_header` de um `location` apaga os do nível de cima, por isso cada `location` repete TODOS os cabeçalhos
 * de segurança. O `try_files` do app de página única é do host: aqui só os cabeçalhos.
 */
export function gerarTrechoNginx(config: ConfiguracaoDeSeguranca): string {
  const seguranca = Object.entries(cabecalhosDeSeguranca(config));
  const bloco = (cabecalho: string): string[] => [
    ...seguranca.map(([nome, valor]) => `    add_header ${nome} "${valor}" always;`),
    `    add_header Cache-Control "${cabecalho}" always;`,
  ];
  const linhas: string[] = [`# ${AVISO_DE_GERADO}`, `# ${AVISO_DE_HSTS}`, ''];
  linhas.push('location / {', ...bloco(PADRAO_DE_CACHE), '}');
  for (const regra of REGRAS_DE_CACHE) {
    const marcador = regra.tipo === 'prefixo' ? '^~ ' : '= ';
    linhas.push('', `location ${marcador}${regra.caminho} {`, ...bloco(regra.valor), '}');
  }
  return `${linhas.join('\n')}\n`;
}
