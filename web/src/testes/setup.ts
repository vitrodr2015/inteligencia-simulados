import '@testing-library/jest-dom/vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { fecharAbas } from './ajudas';
import { servidor } from './servidor';

// Requisição sem handler é erro: nenhum teste depende de rede real.
beforeAll(() => servidor.listen({ onUnhandledFrame: 'error' }));
// O jsdom não tem IndexedDB: o fake-indexeddb o fornece, e cada teste começa com um banco NOVO e vazio.
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  cleanup();
  fecharAbas();
  servidor.resetHandlers();
});
afterAll(() => servidor.close());
