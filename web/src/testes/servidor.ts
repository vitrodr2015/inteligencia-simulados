import { setupServer } from 'msw/node';

/** Servidor de mentira do msw: cada teste põe os próprios handlers; nada sai para a rede real. */
export const servidor = setupServer();
