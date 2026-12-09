import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preview, type PreviewServer } from 'vite';
import { http, passthrough } from 'msw';
import { afterAll, describe, expect, it } from 'vitest';
import {
  cabecalhosDeSeguranca,
  cabecalhosDoCaminho,
  cacheDoCaminho,
  gerarArquivoHeaders,
  gerarTrechoNginx,
  IMUTAVEL,
  REGRAS_DE_CACHE,
  SEM_CACHE,
  UM_DIA,
} from '../../seguranca/cabecalhos';
import { conferirDist } from '../../pwa/conferirDist';
import { montarPoliticaCsp } from '../../seguranca/politicaCsp';
import { servidor } from './servidor';

// Os cabeçalhos de segurança do front (D284): a função, os arquivos GERADOS em dia e o `vite preview` de verdade. Dados FICTÍCIOS.

const PADRAO = { imagens: [], api: null };
const COM_ORIGENS = {
  imagens: ['https://img.exemplo.invalid'],
  api: 'https://api.exemplo.invalid',
};
// O vitest roda na pasta web/: os caminhos partem dela (import.meta.url não é um caminho de arquivo no ambiente jsdom).
const lerGerado = (nome: string) =>
  readFileSync(resolve(process.cwd(), 'seguranca', 'gerados', nome), 'utf8');

describe('cabecalhosDeSeguranca', () => {
  it('deve trazer os seis cabecalhos de seguranca com os valores combinados e a CSP da funcao unica', () => {
    const c = cabecalhosDeSeguranca(COM_ORIGENS);

    expect(c).toEqual({
      'Content-Security-Policy': montarPoliticaCsp(COM_ORIGENS),
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy':
        'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
    });
  });

  it('deve NUNCA emitir HSTS nem Cross-Origin-Embedder-Policy (HSTS so em producao, e COEP quebraria imagens de outra origem)', () => {
    const nomes = Object.keys(cabecalhosDoCaminho(COM_ORIGENS, '/')).map((n) => n.toLowerCase());

    expect(nomes).not.toContain('strict-transport-security');
    expect(nomes).not.toContain('cross-origin-embedder-policy');
  });
});

describe('Cache-Control por caminho', () => {
  it('deve revalidar o HTML, o /, as rotas do app, o manifesto e o sw.js, e deixar os assets com hash imutaveis', () => {
    for (const caminho of [
      '/',
      '/index.html',
      '/historico',
      '/tentativas/abc/resultado',
      '/manifest.webmanifest',
      '/sw.js',
    ]) {
      expect(cacheDoCaminho(caminho), caminho).toBe(SEM_CACHE);
    }
    expect(cacheDoCaminho('/assets/index-abc123.js')).toBe(IMUTAVEL);
    expect(cacheDoCaminho('/assets/index-abc123.css')).toBe(IMUTAVEL);
  });

  it('deve dar um dia aos icones (sem hash no nome) e nunca max-age ao sw.js', () => {
    for (const caminho of [
      '/icone-192.png',
      '/icone-512-maskable.png',
      '/apple-touch-icon.png',
      '/favicon.svg',
    ]) {
      expect(cacheDoCaminho(caminho), caminho).toBe(UM_DIA);
    }
    expect(cacheDoCaminho('/sw.js')).not.toMatch(/max-age/);
    // O runtime do Workbox que o sw.js importa leva hash no nome (muda com o conteúdo): imutável.
    expect(cacheDoCaminho('/workbox-2fbc6a65.js')).toBe(IMUTAVEL);
    expect(REGRAS_DE_CACHE.some((r) => r.caminho === '/sw.js')).toBe(true); // o sw.js da 7b já tem a regra
  });
});

describe('arquivos gerados (_headers e nginx)', () => {
  it('deve o _headers versionado ser exatamente o que a funcao gera (modelo sem origens)', () => {
    expect(lerGerado('_headers')).toBe(gerarArquivoHeaders(PADRAO));
  });

  it('deve o trecho do nginx versionado ser exatamente o que a funcao gera (modelo sem origens)', () => {
    expect(lerGerado('cabecalhos.nginx.conf')).toBe(gerarTrechoNginx(PADRAO));
  });

  it('deve o _headers ter a CSP da funcao, os cabecalhos e as regras de cache, sem HSTS ativo', () => {
    const texto = gerarArquivoHeaders(COM_ORIGENS);

    expect(texto).toContain(`Content-Security-Policy: ${montarPoliticaCsp(COM_ORIGENS)}`);
    expect(texto).toContain('/assets/*\n  Cache-Control: public, max-age=31536000, immutable');
    expect(texto).toContain('/sw.js\n  Cache-Control: no-cache');
    expect(texto).not.toMatch(/^\s*Strict-Transport-Security/m); // só comentado
    expect(texto).toMatch(/^# HSTS/m);
  });

  it('deve o nginx repetir os cabecalhos de seguranca em CADA location (o add_header de dentro apaga o de fora)', () => {
    const texto = gerarTrechoNginx(COM_ORIGENS);
    const locations =
      texto.split('\nlocation ').length - 1 + (texto.startsWith('location ') ? 1 : 0);

    expect(locations).toBe(REGRAS_DE_CACHE.length + 1);
    expect(texto.match(/add_header X-Frame-Options "DENY" always;/g)).toHaveLength(locations);
    expect(texto.match(/add_header Content-Security-Policy /g)).toHaveLength(locations);
    expect(texto).not.toMatch(/^\s*add_header Strict-Transport-Security/m);
  });
});

describe('o vite preview serve os cabecalhos de verdade', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'dist-preview-'));
  let servidorDePreview: PreviewServer | null = null;
  afterAll(async () => {
    await servidorDePreview?.close();
    rmSync(pasta, { recursive: true, force: true });
  });

  it('deve responder em /, em /assets/..., no manifesto e numa rota do app com os cabecalhos e a CSP exata da funcao', async () => {
    // O build roda num PROCESSO FILHO (o mesmo `vite build` do projeto, em produção): dentro do ambiente jsdom do vitest o plugin do service
    // worker não consegue gravar o sw.js (a `URL` do jsdom não é a do Node), e o NODE_ENV=test do vitest deixaria o JS sem minificar.
    execFileSync(
      process.execPath,
      [
        resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js'),
        'build',
        '--outDir',
        pasta,
        '--emptyOutDir',
        '--logLevel',
        'silent',
      ],
      { cwd: process.cwd(), env: { ...process.env, NODE_ENV: 'production' }, stdio: 'pipe' },
    );
    expect(conferirDist(pasta, PADRAO)).toEqual([]); // o dist REAL passa na conferência (inclui o sw.js)
    servidorDePreview = await preview({
      mode: 'production',
      logLevel: 'silent',
      build: { outDir: pasta },
      preview: { port: 0, host: '127.0.0.1', strictPort: false },
    });
    const endereco = servidorDePreview.httpServer.address();
    const porta = typeof endereco === 'object' && endereco !== null ? endereco.port : 0;
    expect(porta).toBeGreaterThan(0);
    servidor.use(http.all(`http://127.0.0.1:${porta}/*`, () => passthrough()));
    const base = `http://127.0.0.1:${porta}`;
    const esperadoDeSeguranca = cabecalhosDeSeguranca(PADRAO);

    const html = readFileSync(join(pasta, 'index.html'), 'utf8');
    const arquivoDeAsset = /\/assets\/[^"']+\.js/.exec(html)?.[0] as string;
    const respostas = await Promise.all(
      ['/', '/historico', arquivoDeAsset, '/manifest.webmanifest', '/icone-192.png', '/sw.js'].map(
        async (caminho) => ({
          caminho,
          resposta: await fetch(base + caminho),
        }),
      ),
    );

    for (const { caminho, resposta } of respostas) {
      expect(resposta.status, caminho).toBe(200);
      for (const [nome, valor] of Object.entries(esperadoDeSeguranca)) {
        expect(resposta.headers.get(nome), `${caminho} ${nome}`).toBe(valor);
      }
      expect(resposta.headers.get('cache-control'), caminho).toBe(cacheDoCaminho(caminho));
      expect(resposta.headers.get('strict-transport-security'), caminho).toBeNull();
    }
    const raiz = respostas.find((r) => r.caminho === '/')?.resposta;
    expect(raiz?.headers.get('content-security-policy')).toBe(montarPoliticaCsp(PADRAO));
    expect(
      respostas
        .find((r) => r.caminho === '/manifest.webmanifest')
        ?.resposta.headers.get('content-type'),
    ).toMatch(/json|manifest/);
    expect(
      respostas.find((r) => r.caminho === '/icone-192.png')?.resposta.headers.get('content-type'),
    ).toBe('image/png');
    // O service worker NUNCA fica preso em cache: no-cache (nunca max-age) e javascript; e o index.html do preview não tem script inline.
    const sw = respostas.find((r) => r.caminho === '/sw.js')?.resposta;
    expect(sw?.headers.get('cache-control')).toBe('no-cache');
    expect(sw?.headers.get('cache-control')).not.toMatch(/max-age/);
    expect(sw?.headers.get('content-type')).toMatch(/javascript/);
    const doPreview = await (await fetch(`${base}/`)).text();
    expect(doPreview).not.toMatch(/<script(?![^>]*\bsrc=)/i);
  }, 60_000);
});
