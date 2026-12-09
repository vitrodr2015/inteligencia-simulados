import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gerarArquivoHeaders, gerarTrechoNginx } from '../seguranca/cabecalhos.ts';
import type { ConfiguracaoDeSeguranca } from '../seguranca/origens.ts';
import { montarPoliticaCsp } from '../seguranca/politicaCsp.ts';
import { lerTamanhoDoPng } from './icones.ts';

// A conferência do `dist/` depois do build (D285), em Node puro. Devolve a lista de PROBLEMAS (vazia = tudo certo). O `verificar` roda
// isto logo depois do `vite build`; os testes usam `dist` falsos em pasta temporária.

/** Teto do maior JS do build (bytes). O build da 6b tinha 406,33 kB; a 7b acrescentará o `workbox-window` e o registro do SW. */
export const LIMITE_DO_JS_EM_BYTES = 450 * 1000;
/** Teto do maior CSS (bytes). A 6b tinha 5,96 kB. */
export const LIMITE_DO_CSS_EM_BYTES = 10 * 1000;

const EXTENSOES_DE_TEXTO = [
  '.html',
  '.js',
  '.css',
  '.json',
  '.webmanifest',
  '.svg',
  '.txt',
  '.conf',
  '.map',
];
const SEM_EXTENSAO_DE_TEXTO = ['_headers'];

/** Marcas que NUNCA podem estar no `dist` (segredo ou resto de fixture de teste). */
const PROIBIDOS_EM_QUALQUER_ARQUIVO: readonly { termo: string; porque: string }[] = [
  { termo: 'tempo' + 'GastoMs', porque: 'campo de comportamento nunca usado (D24)' },
  { termo: 'JWT_' + 'SECRET', porque: 'segredo' },
  { termo: 'ADMIN_' + 'SENHA', porque: 'segredo' },
  { termo: 'DB_' + 'PASSWORD', porque: 'segredo' },
  { termo: '-----BEGIN', porque: 'chave privada' },
  { termo: 'exemplo.' + 'invalid', porque: 'dado de teste' },
  { termo: 'refresh-' + 'ficticio', porque: 'dado de teste' },
];
/** Nos arquivos que NÃO são o código do app, nenhuma menção às rotas de resultado e histórico (o app em si as conhece). */
const PROIBIDOS_FORA_DO_JS = ['/resultado', '/historico'];
/** Só no HTML, no CSS, no manifesto e no SVG: o JS do app inclui `new URL('http://localhost')` do roteador, e `_headers` pode ter a API local. */
const EXTENSOES_DO_SHELL = ['.html', '.css', '.webmanifest', '.svg'];

function listar(pasta: string, base = pasta): string[] {
  const achados: string[] = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) achados.push(...listar(caminho, base));
    else achados.push(caminho.slice(base.length + 1).replaceAll('\\', '/'));
  }
  return achados.sort();
}

const ehTexto = (arquivo: string): boolean =>
  EXTENSOES_DE_TEXTO.some((extensao) => arquivo.endsWith(extensao)) ||
  SEM_EXTENSAO_DE_TEXTO.includes(arquivo);

const daMesmaOrigem = (endereco: string): boolean =>
  !/^[a-z][a-z0-9+.-]*:/i.test(endereco) && !endereco.startsWith('//');

/** Confere o HTML: sem script, estilo nem evento inline; todo `src` e `href` de script e link é da mesma origem. */
function conferirHtml(html: string, problemas: string[]): string[] {
  const manifestos: string[] = [];
  for (const marca of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const atributos = marca[1] ?? '';
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(atributos)?.[1];
    if (src === undefined) problemas.push('index.html tem <script> inline (sem src).');
    else if (!daMesmaOrigem(src))
      problemas.push(`index.html tem <script src> de outra origem: ${src}`);
    else if ((marca[2] ?? '').trim() !== '')
      problemas.push('index.html tem <script src> com código dentro.');
  }
  if (/<style\b/i.test(html)) problemas.push('index.html tem <style> inline.');
  for (const marca of html.matchAll(/<[a-z][^>]*>/gi)) {
    if (/\s(on[a-z]+)\s*=/i.test(marca[0]))
      problemas.push(`index.html tem atributo de evento inline: ${marca[0].slice(0, 60)}`);
    if (/\sstyle\s*=/i.test(marca[0])) problemas.push('index.html tem atributo style inline.');
  }
  for (const marca of html.matchAll(/<link\b([^>]*)>/gi)) {
    const atributos = marca[1] ?? '';
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(atributos)?.[1];
    if (href === undefined) continue;
    if (!daMesmaOrigem(href)) problemas.push(`index.html tem <link> de outra origem: ${href}`);
    if (/\brel\s*=\s*["']manifest["']/i.test(atributos)) manifestos.push(href);
  }
  return manifestos;
}

function conferirManifesto(dir: string, href: string, problemas: string[]): void {
  const caminho = join(dir, href.replace(/^\//, ''));
  if (!existsSync(caminho)) {
    problemas.push(`O manifesto ${href} citado no index.html não existe no dist.`);
    return;
  }
  let manifesto: Record<string, unknown>;
  try {
    manifesto = JSON.parse(readFileSync(caminho, 'utf8')) as Record<string, unknown>;
  } catch {
    problemas.push(`O manifesto ${href} não é JSON válido.`);
    return;
  }
  for (const campo of [
    'name',
    'short_name',
    'start_url',
    'scope',
    'display',
    'lang',
    'theme_color',
    'background_color',
  ]) {
    if (typeof manifesto[campo] !== 'string' || manifesto[campo] === '') {
      problemas.push(`O manifesto não tem o campo "${campo}".`);
    }
  }
  if (manifesto.display !== 'standalone')
    problemas.push('O manifesto não tem display "standalone".');
  const icones = Array.isArray(manifesto.icons)
    ? (manifesto.icons as Record<string, unknown>[])
    : [];
  const finalidades = icones.map((icone) => `${icone.sizes}:${icone.purpose ?? 'any'}`);
  for (const exigido of ['192x192:any', '512x512:any', '512x512:maskable']) {
    if (!finalidades.includes(exigido)) problemas.push(`O manifesto não tem o ícone ${exigido}.`);
  }
  for (const icone of icones) {
    const src = typeof icone.src === 'string' ? icone.src : '';
    const arquivo = join(dir, src.replace(/^\//, ''));
    if (src === '' || !existsSync(arquivo)) {
      problemas.push(`O ícone ${src || '(sem src)'} do manifesto não existe no dist.`);
      continue;
    }
    const tamanho = lerTamanhoDoPng(new Uint8Array(readFileSync(arquivo)));
    const declarado = typeof icone.sizes === 'string' ? icone.sizes : '';
    if (tamanho === null) problemas.push(`O ícone ${src} não é um PNG válido.`);
    else if (`${tamanho.largura}x${tamanho.altura}` !== declarado) {
      problemas.push(
        `O ícone ${src} tem ${tamanho.largura}x${tamanho.altura}, mas o manifesto declara ${declarado}.`,
      );
    }
  }
}

/** Confere o `dist/` e devolve os problemas encontrados. */
export function conferirDist(
  dir: string,
  config: ConfiguracaoDeSeguranca,
  limites: { js?: number; css?: number } = {},
): string[] {
  const problemas: string[] = [];
  const indice = join(dir, 'index.html');
  if (!existsSync(indice)) return [`${dir} não tem index.html (rode o build antes).`];
  const arquivos = listar(dir);

  const manifestos = conferirHtml(readFileSync(indice, 'utf8'), problemas);
  if (manifestos.length === 0) problemas.push('O index.html não tem <link rel="manifest">.');
  for (const href of manifestos) conferirManifesto(dir, href, problemas);

  // Os cabeçalhos gravados no build são exatamente os da função (e a política não tem nada frouxo).
  const esperado = new Map([
    ['_headers', gerarArquivoHeaders(config)],
    ['cabecalhos.nginx.conf', gerarTrechoNginx(config)],
  ]);
  for (const [nome, conteudo] of esperado) {
    const caminho = join(dir, nome);
    if (!existsSync(caminho)) problemas.push(`O dist não tem ${nome}.`);
    else if (readFileSync(caminho, 'utf8') !== conteudo)
      problemas.push(`${nome} está diferente do que a fonte única gera.`);
  }
  const politica = montarPoliticaCsp(config);
  if (/'unsafe-(inline|eval)'/.test(politica) || /(^|[\s;])\*([\s;]|$)/.test(politica)) {
    problemas.push('A política CSP tem unsafe-inline, unsafe-eval ou curinga.');
  }

  let maiorJs = 0;
  let maiorCss = 0;
  for (const arquivo of arquivos) {
    const tamanho = statSync(join(dir, arquivo)).size;
    if (arquivo.endsWith('.js') && !arquivo.endsWith('.map')) maiorJs = Math.max(maiorJs, tamanho);
    if (arquivo.endsWith('.css')) maiorCss = Math.max(maiorCss, tamanho);
    if (!ehTexto(arquivo)) continue;
    const texto = readFileSync(join(dir, arquivo), 'utf8');
    for (const { termo, porque } of PROIBIDOS_EM_QUALQUER_ARQUIVO) {
      if (texto.includes(termo)) problemas.push(`${arquivo} contém "${termo}" (${porque}).`);
    }
    if (
      EXTENSOES_DO_SHELL.some((extensao) => arquivo.endsWith(extensao)) &&
      texto.includes('localhost')
    ) {
      problemas.push(`${arquivo} cita "localhost" (dado de desenvolvimento).`);
    }
    if (!arquivo.endsWith('.js')) {
      for (const termo of PROIBIDOS_FORA_DO_JS) {
        if (texto.includes(termo))
          problemas.push(`${arquivo} cita "${termo}" (só o código do app pode).`);
      }
    }
  }
  const limiteJs = limites.js ?? LIMITE_DO_JS_EM_BYTES;
  const limiteCss = limites.css ?? LIMITE_DO_CSS_EM_BYTES;
  if (maiorJs > limiteJs)
    problemas.push(`O maior JS tem ${maiorJs} bytes, acima do limite de ${limiteJs}.`);
  if (maiorCss > limiteCss)
    problemas.push(`O maior CSS tem ${maiorCss} bytes, acima do limite de ${limiteCss}.`);
  return problemas;
}
