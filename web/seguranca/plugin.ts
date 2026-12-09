import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { cabecalhosDoCaminho, gerarArquivoHeaders, gerarTrechoNginx } from './cabecalhos.ts';
import type { ConfiguracaoDeSeguranca } from './origens.ts';

/**
 * O plugin do Vite que aplica a fonte única de cabeçalhos (D284): no `vite preview` (que serve o `dist/`) e, no build, grava
 * `dist/_headers` e `dist/cabecalhos.nginx.conf`. No `vite dev` NADA é aplicado: o Vite injeta script e estilo inline para o hot reload,
 * que uma CSP estrita bloquearia.
 */
export function segurancaDoFront(config: ConfiguracaoDeSeguranca): Plugin {
  return {
    name: 'seguranca-do-front',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: gerarArquivoHeaders(config) });
      this.emitFile({
        type: 'asset',
        fileName: 'cabecalhos.nginx.conf',
        source: gerarTrechoNginx(config),
      });
    },
    configurePreviewServer(servidor) {
      servidor.middlewares.use((pedido: IncomingMessage, resposta: ServerResponse, proximo) => {
        const caminho = (pedido.url ?? '/').split('?')[0] ?? '/';
        const cabecalhos = cabecalhosDoCaminho(config, caminho);
        // Aplica no momento de escrever a resposta, depois de qualquer cabeçalho que o servidor de arquivos tenha posto.
        const escreverOriginal = resposta.writeHead.bind(resposta);
        resposta.writeHead = ((...argumentos: unknown[]) => {
          for (const [nome, valor] of Object.entries(cabecalhos)) resposta.setHeader(nome, valor);
          // Se o servidor de arquivos passou cabeçalhos no próprio writeHead, os NOSSOS valem (sem diferenciar maiúsculas).
          for (const argumento of argumentos) {
            if (typeof argumento !== 'object' || argumento === null || Array.isArray(argumento))
              continue;
            const doServidor = argumento as Record<string, unknown>;
            for (const chave of Object.keys(doServidor)) {
              if (
                Object.keys(cabecalhos).some((nome) => nome.toLowerCase() === chave.toLowerCase())
              ) {
                delete doServidor[chave];
              }
            }
          }
          return (escreverOriginal as (...a: unknown[]) => ServerResponse)(...argumentos);
        }) as typeof resposta.writeHead;
        proximo();
      });
    },
  };
}
