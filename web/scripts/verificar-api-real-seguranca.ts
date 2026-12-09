// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview, type PreviewServer } from 'vite';
import { describe, expect, it } from 'vitest';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import { criarArmazenamentoDaFila } from '../src/fila/armazenamentoDaFila';
import { buscarPaginaDoHistorico } from '../src/historico/api';
import { buscarTentativa, iniciarTentativa } from '../src/provas/api';
import { buscarResultado } from '../src/resultado/api';
import { abrirBanco, criarArmazenamento } from '../src/sessao/armazenamento';
import { criarBloqueio } from '../src/sessao/bloqueio';
import { criarCanal } from '../src/sessao/canal';
import { criarGerente } from '../src/sessao/gerente';
import { enviarFinalizar } from '../src/tentativa/envio';
import { conferirDist } from '../pwa/conferirDist';
import { NEGADOS_NO_FALLBACK } from '../pwa/configuracaoDoSw';
import { cabecalhosDeSeguranca, cacheDoCaminho } from '../seguranca/cabecalhos';
import { lerConfiguracaoDeSeguranca } from '../seguranca/origens';
import { montarPoliticaCsp } from '../seguranca/politicaCsp';
import { obterSementeCompartilhada } from './semente-da-rodada';

// Fatia 7a: o front REAL (build + vite preview) contra a API REAL, sem navegador. Dados FICTÍCIOS. Prova que os cabeçalhos do front saem
// como a função manda e que a CSP (connect-src) e o CORS da API combinam; o que só o navegador prova está no relatório.

const API = baseUrlConfigurada(); // VITE_API_BASE_URL do roteiro: http://localhost:8099
const ORIGEM_DO_PREVIEW = 'http://localhost:4173'; // a mesma que a API aceita em CORS_ALLOWED_ORIGINS
const aleatorio = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const nota = (texto: string) => process.stdout.write(`    [real] ${texto}\n`);

function novaAba(nomeDoBanco: string) {
  const api = criarCliente(API);
  const banco = abrirBanco(nomeDoBanco);
  const gerente = criarGerente({
    api,
    armazenamento: criarArmazenamento(nomeDoBanco, banco),
    armazenamentoDaFila: criarArmazenamentoDaFila(banco),
    bloqueio: criarBloqueio(undefined),
    canal: criarCanal(`canal-real-7a-${nomeDoBanco}`),
  });
  api.use(gerente.middleware);
  return { api, gerente };
}

describe('API real: o front servido pelo preview e a API (fatia 7a)', () => {
  it('cabeçalhos do preview, CSP exata, CORS da origem do preview, no-store das rotas sensíveis', async () => {
    process.env.NODE_ENV = 'production'; // o vitest põe 'test' e o build sairia sem minificar (React de desenvolvimento)
    const config = lerConfiguracaoDeSeguranca({ VITE_API_BASE_URL: API });
    expect(config.api).toBe(API); // a origem da API entrou na configuração (connect-src)
    const pasta = mkdtempSync(join(tmpdir(), 'dist-real-'));
    let servidorDePreview: PreviewServer | null = null;
    try {
      await build({
        mode: 'production',
        logLevel: 'silent',
        build: { outDir: pasta, emptyOutDir: true },
      });
      expect(conferirDist(pasta, config)).toEqual([]);
      servidorDePreview = await preview({
        mode: 'production',
        logLevel: 'silent',
        build: { outDir: pasta },
        preview: { port: 4173, host: 'localhost', strictPort: true },
      });

      // 1) cabeçalhos em /, em /assets/..., no manifesto e numa rota do app, e a CSP exata da função
      const esperado = cabecalhosDeSeguranca(config);
      const politica = montarPoliticaCsp(config);
      expect(politica).toContain(`connect-src 'self' ${API}`);
      const html = await (await fetch(`${ORIGEM_DO_PREVIEW}/`)).text();
      const asset = /\/assets\/[^"']+\.js/.exec(html)?.[0] as string;
      const caminhos = [
        '/',
        '/historico',
        '/tentativas/abc/resultado',
        asset,
        '/manifest.webmanifest',
        '/icone-512-maskable.png',
      ];
      for (const caminho of caminhos) {
        const resposta = await fetch(ORIGEM_DO_PREVIEW + caminho);
        expect(resposta.status, caminho).toBe(200);
        for (const [nome, valor] of Object.entries(esperado)) {
          expect(resposta.headers.get(nome), `${caminho} ${nome}`).toBe(valor);
        }
        expect(resposta.headers.get('content-security-policy'), caminho).toBe(politica);
        expect(resposta.headers.get('cache-control'), caminho).toBe(cacheDoCaminho(caminho));
        expect(resposta.headers.get('strict-transport-security'), caminho).toBeNull();
      }
      nota(
        `PREVIEW: ${caminhos.length} caminhos (/, rota do app, rota do resultado, asset com hash, manifesto, ícone maskable) com os 6 cabeçalhos de segurança iguais aos da função, Cache-Control certo por tipo (assets imutáveis; HTML e manifesto no-cache), sem HSTS; Content-Security-Policy idêntica à string da função, com connect-src 'self' ${API}`,
      );

      // 1b) O service worker (7b): servido com no-cache, só do shell, sem tocar a API
      const respostaDoSw = await fetch(ORIGEM_DO_PREVIEW + '/sw.js');
      const textoDoSw = await respostaDoSw.text();
      expect(respostaDoSw.status).toBe(200);
      expect(respostaDoSw.headers.get('cache-control')).toBe('no-cache');
      expect(respostaDoSw.headers.get('content-type')).toMatch(/javascript/);
      expect(respostaDoSw.headers.get('content-security-policy')).toBe(politica);
      const doPrecache = [...textoDoSw.matchAll(/url:"([^"]+)"/g)]
        .map((m) => m[1] as string)
        .sort();
      const doShell = [
        'index.html',
        'manifest.webmanifest',
        'favicon.svg',
        'apple-touch-icon.png',
        ...readdirSync(pasta).filter((a) => /^icone-.*\.png$/.test(a)),
        ...readdirSync(join(pasta, 'assets')).map((a) => 'assets/' + a),
      ].sort();
      expect(doPrecache).toEqual(doShell); // o precache é exatamente o shell do dist: nada a mais, nada a menos
      for (const url of doPrecache)
        expect(readFileSync(join(pasta, url)).length, url).toBeGreaterThan(0);
      expect(textoDoSw).not.toMatch(
        /CacheFirst|NetworkFirst|StaleWhileRevalidate|clientsClaim|clients\.claim/,
      );
      expect(textoDoSw.match(/skipWaiting/g)).toHaveLength(1); // só no handler da mensagem SKIP_WAITING
      const semNegados = NEGADOS_NO_FALLBACK.reduce(
        (t, negado) => t.split(negado.toString()).join(''),
        textoDoSw,
      );
      expect(semNegados).not.toMatch(/api/i);
      nota(
        'SERVICE WORKER: /sw.js servido com Cache-Control: no-cache, javascript e os cabeçalhos de segurança; o precache (' +
          doPrecache.length +
          ' arquivos) é EXATAMENTE o shell do dist (index.html, manifesto, favicon, ícones e os JS/CSS com hash), sem nenhum arquivo citado que não exista; nenhuma estratégia de cache em tempo de execução, nenhum clientsClaim, skipWaiting só no handler da mensagem; a única menção a /api no sw.js é a lista de negados da navegação, então nenhuma chamada à API passa pelo service worker',
      );

      // 2) CORS da API aceita a origem do preview (e só ela)
      const preflight = await fetch(`${API}/api/v1/auth/signin`, {
        method: 'OPTIONS',
        headers: {
          Origin: ORIGEM_DO_PREVIEW,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'authorization,content-type',
        },
      });
      expect(preflight.status).toBeLessThan(300);
      expect(preflight.headers.get('access-control-allow-origin')).toBe(ORIGEM_DO_PREVIEW);
      const outra = await fetch(`${API}/api/v1/auth/signin`, {
        method: 'OPTIONS',
        headers: { Origin: 'http://localhost:9999', 'Access-Control-Request-Method': 'POST' },
      });
      expect(outra.status).toBe(403);
      const comOrigem = await fetch(`${API}/api/v1/termos/vigente`, {
        headers: { Origin: ORIGEM_DO_PREVIEW },
      });
      expect(comOrigem.headers.get('access-control-allow-origin')).toBe(ORIGEM_DO_PREVIEW);
      const expostos = (comOrigem.headers.get('access-control-expose-headers') ?? '').toLowerCase();
      for (const cabecalho of ['date', 'retry-after', 'location'])
        expect(expostos).toContain(cabecalho);
      nota(
        `CORS: o preflight de ${ORIGEM_DO_PREVIEW} é aceito (allow-origin igual à origem; status ${preflight.status}); outra origem (localhost:9999) recebe 403; a resposta normal expõe Date, Retry-After e Location. A origem do connect-src (${API}) é exatamente a que o app chama.`,
      );

      // 3) no-store nas rotas sensíveis, com os módulos reais (R7)
      const registradas: { url: string; status: number; cache: string | null }[] = [];
      const fetchOriginal = globalThis.fetch;
      globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
        const resposta = await fetchOriginal(entrada, init);
        const url = entrada instanceof Request ? entrada.url : String(entrada);
        if (url.startsWith(API))
          registradas.push({
            url,
            status: resposta.status,
            cache: resposta.headers.get('Cache-Control'),
          });
        return resposta;
      };
      try {
        const semente = await obterSementeCompartilhada(API);
        const aba = novaAba('banco-7a');
        const email = `aluno.${aleatorio(6)}@exemplo.invalid`;
        const senha = `Aa1-${aleatorio(12)}`;
        const termos = await buscarTermosVigentes(aba.api);
        await aba.gerente.cadastrar({
          nome: 'Aluno Ficticio da Verificacao',
          email,
          dataNascimento: '2008-05-10',
          senha,
          aceiteTermosVersao: termos.versao,
        });
        await aba.gerente.entrar(email, senha);
        const t = await iniciarTentativa(aba.api, semente.provaId);
        await buscarTentativa(aba.api, t.id);
        await enviarFinalizar(aba.api, t.id);
        await buscarResultado(aba.api, t.id);
        await buscarPaginaDoHistorico(aba.api, 0);
        await aba.api.GET('/api/v1/provas', { params: { query: { page: '0' } } });
        await aba.api.GET('/api/v1/me');
      } finally {
        globalThis.fetch = fetchOriginal;
      }
      const sensiveis = registradas.filter((r) =>
        /\/(auth\/signin|auth\/register|me|provas|tentativas)/.test(r.url),
      );
      expect(sensiveis.length).toBeGreaterThanOrEqual(7);
      for (const r of sensiveis) expect(r.cache ?? '', r.url).toMatch(/no-store/);
      nota(
        `R7: ${sensiveis.length} respostas sensíveis da API (cadastro, signin, me, provas, iniciar, GET da tentativa, finalizar, resultado, histórico) TODAS com Cache-Control: no-store; as ${registradas.length} chamadas à API do roteiro saíram só para ${API}`,
      );
    } finally {
      await servidorDePreview?.close();
      rmSync(pasta, { recursive: true, force: true });
    }
  }, 120_000);
});
