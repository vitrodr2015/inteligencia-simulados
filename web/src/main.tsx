import './estilos/tokens.css';
import './estilos/base.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { ErroDaApi } from './api/erro';
import { servicoReal } from './pwa/instancia';

// Erro de resposta (4xx e 5xx) não é repetido sozinho; só falha de rede, uma vez.
const consultas = new QueryClient({
  defaultOptions: {
    queries: { retry: (tentativas, erro) => !(erro instanceof ErroDaApi) && tentativas < 1 },
  },
});

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Elemento #raiz não encontrado no index.html.');

// Registra o service worker (só no build de produção e só se o navegador suporta; senão não faz nada).
servicoReal.iniciar();

createRoot(raiz).render(
  <StrictMode>
    <QueryClientProvider client={consultas}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
