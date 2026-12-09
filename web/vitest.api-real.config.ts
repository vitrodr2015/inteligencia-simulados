import { defineConfig } from 'vitest/config';

// Só para `npm run api:real` (verificação contra a API real). Fora do `verificar` e do CI.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: [
      'scripts/verificar-api-real.ts',
      'scripts/verificar-api-real-uma-aba.ts',
      'scripts/verificar-api-real-fila-final.ts',
      'scripts/verificar-api-real-resultado.ts',
      'scripts/verificar-api-real-historico.ts',
      'scripts/verificar-api-real-seguranca.ts',
    ],
    setupFiles: ['fake-indexeddb/auto'],
    testTimeout: 60_000,
    reporters: ['verbose'],
    // Rodada sequencial: cada passo depende do anterior.
    fileParallelism: false,
  },
});
