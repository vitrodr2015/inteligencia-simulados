import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// O proxy evita CORS no desenvolvimento: o navegador chama /api na mesma origem do Vite e ele repassa à API local.
export default defineConfig({
  plugins: [react()],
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
});
