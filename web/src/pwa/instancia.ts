import { Workbox } from 'workbox-window';
import {
  criarServicoDeAtualizacao,
  type ServicoDeAtualizacao,
  type WorkboxMinimo,
} from './servicoDeAtualizacao';

// O serviço REAL do app (D286): `workbox-window` e o registro do service worker só existem em src/pwa/ (a guarda confere). Só registra no
// build de produção e se o navegador tem service worker; senão `iniciar()` não faz nada e o app funciona igual, sem aviso.

function workboxReal(endereco: string): WorkboxMinimo {
  const wb = new Workbox(endereco);
  return {
    register: () => wb.register(),
    addEventListener: (tipo, ouvinte) => wb.addEventListener(tipo, () => ouvinte()),
    messageSkipWaiting: () => wb.messageSkipWaiting(),
    update: () => wb.update(),
  };
}

export const servicoReal: ServicoDeAtualizacao = criarServicoDeAtualizacao({
  producao: import.meta.env.PROD,
  temServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  criarWorkbox: workboxReal,
  repetir: (tarefa, ms) => {
    const id = setInterval(tarefa, ms);
    return () => clearInterval(id);
  },
  aoFicarVisivel: (tarefa) => {
    const ouvinte = () => {
      if (document.visibilityState === 'visible') tarefa();
    };
    document.addEventListener('visibilitychange', ouvinte);
    return () => document.removeEventListener('visibilitychange', ouvinte);
  },
  recarregar: () => window.location.reload(),
});
