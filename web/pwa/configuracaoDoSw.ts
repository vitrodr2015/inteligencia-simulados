import type { GenerateSWOptions } from 'workbox-build';

// A configuração do service worker do app (D286), num módulo para o vite.config.ts e os testes lerem o MESMO objeto. O service worker
// guarda SÓ o shell (HTML, JS, CSS, manifesto e ícones, todos com hash ou versão) e NUNCA toca `/api`. Regras (CLAUDE.md, regra 5):
// - NENHUM `runtimeCaching`: sem rota de `fetch` registrada, o worker nem chama `respondWith` para a API, para imagens de questão ou
//   para qualquer dado (resultado e histórico incluídos); essas chamadas vão direto à rede;
// - `skipWaiting` e `clientsClaim` FALSOS: o worker novo espera (modo `prompt`) até o aluno aceitar o aviso, e nenhuma aba muda de
//   controlador sozinha. Para pular a espera o worker só responde à mensagem `SKIP_WAITING` que o app manda a pedido do aluno.

/** O que entra no precache: só o shell. `_headers` e o trecho do nginx NÃO entram (não são do navegador). */
export const PADROES_DO_SHELL: readonly string[] = [
  'index.html',
  'assets/**/*.{js,css}',
  'manifest.webmanifest',
  'icone-*.png',
  'apple-touch-icon.png',
  'favicon.svg',
];

/** Caminhos que NUNCA recebem o `index.html` de volta: a API e qualquer caminho de arquivo (tem extensão). */
export const NEGADOS_NO_FALLBACK: readonly RegExp[] = [/^\/api(\/|$)/, /\/[^/?]+\.[^/]+$/];

export const OPCOES_DO_WORKBOX: Pick<
  GenerateSWOptions,
  | 'globPatterns'
  | 'navigateFallback'
  | 'navigateFallbackDenylist'
  | 'cleanupOutdatedCaches'
  | 'skipWaiting'
  | 'clientsClaim'
  | 'sourcemap'
> = {
  globPatterns: [...PADROES_DO_SHELL],
  navigateFallback: '/index.html',
  navigateFallbackDenylist: [...NEGADOS_NO_FALLBACK],
  cleanupOutdatedCaches: true,
  skipWaiting: false,
  clientsClaim: false,
  sourcemap: false,
};
