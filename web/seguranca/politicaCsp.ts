import type { ConfiguracaoDeSeguranca } from './origens.ts';

/**
 * A ÚNICA função que escreve a política CSP do front (D284). Alimenta o `vite preview`, o `dist/_headers` e o trecho do nginx; nenhum
 * outro arquivo repete a política (a guarda confere).
 *
 * - Sem 'unsafe-inline', sem 'unsafe-eval' e sem nonce: o build do Vite só tem `<script type="module" src>` externo e CSS em arquivo.
 * - `frame-ancestors` SÓ vale por cabeçalho (não funciona em `<meta>`) e não cai em `default-src`; por isso a política vai por cabeçalho
 *   e nunca por `<meta>`.
 * - Não há `upgrade-insecure-requests` aqui: ele só faz sentido com HTTPS de produção (Módulo 17).
 * - Para ensaiar em modo só relatório no primeiro deploy, o host troca o NOME do cabeçalho para `Content-Security-Policy-Report-Only`
 *   (o valor é o mesmo): é uma linha no host (D284).
 */
export function montarPoliticaCsp(config: ConfiguracaoDeSeguranca): string {
  const imagens = ["'self'", ...config.imagens].join(' ');
  const conexoes = ["'self'", ...(config.api === null ? [] : [config.api])].join(' ');
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src ${imagens}`,
    `connect-src ${conexoes}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self'",
  ].join('; ');
}
