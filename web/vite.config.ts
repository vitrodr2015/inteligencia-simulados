import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { OPCOES_DO_WORKBOX } from './pwa/configuracaoDoSw.ts';
import { lerConfiguracaoDeSeguranca } from './seguranca/origens.ts';
import { segurancaDoFront } from './seguranca/plugin.ts';

// O proxy evita CORS no desenvolvimento: o navegador chama /api na mesma origem do Vite e ele repassa à API local.
// A CSP e os cabeçalhos de segurança saem de web/seguranca/ (fonte única, D284): o `vite preview` os aplica e o build grava
// dist/_headers e dist/cabecalhos.nginx.conf. Variáveis inválidas (origem de imagem ou da API) FAZEM O BUILD FALHAR com mensagem clara.
export default defineConfig(({ mode }) => {
  const seguranca = lerConfiguracaoDeSeguranca(loadEnv(mode, process.cwd(), 'VITE_'));
  return {
    plugins: [
      react(),
      segurancaDoFront(seguranca),
      // Service worker só do shell (D286). O manifesto é UM só (web/public/manifest.webmanifest): o plugin não gera outro. Sem registro
      // injetado: o app registra por módulo (src/pwa/, workbox-window), para a CSP `script-src 'self'` continuar valendo. Sem service
      // worker no `vite dev` (devOptions desligado).
      VitePWA({
        strategies: 'generateSW',
        registerType: 'prompt',
        injectRegister: false,
        manifest: false,
        workbox: OPCOES_DO_WORKBOX,
        devOptions: { enabled: false },
      }),
    ],
    build: {
      // Nenhum asset vira data: URI (a CSP não precisa de data: em img-src nem em font-src).
      assetsInlineLimit: 0,
    },
    server: {
      proxy: {
        '/api': 'http://localhost:8080',
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/testes/setup.ts'],
      css: true,
    },
  };
});
