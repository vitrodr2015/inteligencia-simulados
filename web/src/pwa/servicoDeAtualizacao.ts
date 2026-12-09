// O serviço de atualização do service worker (D286, D287): registra o worker (SÓ em produção e só se o navegador suporta), avisa quando
// há versão nova esperando e a aplica A PEDIDO do aluno. Nada aqui decide se é seguro atualizar (isso é de `emProva.ts` e do componente).
// As dependências entram por parâmetro, então os testes usam um worker de mentira.

/** O que o serviço usa do `Workbox` do workbox-window. */
export interface WorkboxMinimo {
  register(): Promise<unknown>;
  addEventListener(tipo: 'waiting' | 'controlling', ouvinte: () => void): void;
  messageSkipWaiting(): void;
  update(): Promise<void>;
}

export interface DependenciasDoServico {
  /** Só o build de produção registra o worker (nunca o `vite dev`). */
  readonly producao: boolean;
  readonly temServiceWorker: boolean;
  criarWorkbox(endereco: string): WorkboxMinimo;
  /** Repete `tarefa` a cada `ms`; devolve o cancelamento. */
  repetir(tarefa: () => void, ms: number): () => void;
  /** Chama `tarefa` cada vez que a aba volta a ficar visível; devolve o cancelamento. */
  aoFicarVisivel(tarefa: () => void): () => void;
  recarregar(): void;
}

export interface EstadoDoServico {
  /** Há uma versão nova instalada, esperando. */
  readonly disponivel: boolean;
  /** O aluno escolheu "Depois": o aviso fica escondido até a próxima checagem. */
  readonly dispensada: boolean;
}

export interface ServicoDeAtualizacao {
  iniciar(): void;
  estado(): EstadoDoServico;
  assinar(ouvinte: () => void): () => void;
  /** "Depois": esconde o aviso até a próxima checagem. */
  dispensar(): void;
  /** Pede ao worker novo que assuma e recarrega a aba UMA vez quando ele assumir. Chamar de novo não faz nada. */
  atualizar(): void;
}

export const ENDERECO_DO_SERVICE_WORKER = '/sw.js';
/** De quanto em quanto tempo o app procura versão nova (1 hora, D287). */
export const INTERVALO_DA_CHECAGEM_MS = 60 * 60 * 1000;

export function criarServicoDeAtualizacao(
  dependencias: DependenciasDoServico,
): ServicoDeAtualizacao {
  let estado: EstadoDoServico = { disponivel: false, dispensada: false };
  const ouvintes = new Set<() => void>();
  let worker: WorkboxMinimo | null = null;
  let iniciado = false;
  let atualizando = false;
  let recarregou = false;

  const mudar = (novo: EstadoDoServico) => {
    if (novo.disponivel === estado.disponivel && novo.dispensada === estado.dispensada) return;
    estado = novo;
    for (const ouvinte of [...ouvintes]) ouvinte();
  };

  const checar = () => {
    // A próxima checagem traz de volta o aviso que o aluno escondeu com "Depois".
    mudar({ ...estado, dispensada: false });
    void worker?.update().catch(() => undefined);
  };

  return {
    iniciar() {
      if (iniciado || !dependencias.producao || !dependencias.temServiceWorker) return;
      iniciado = true;
      worker = dependencias.criarWorkbox(ENDERECO_DO_SERVICE_WORKER);
      worker.addEventListener('waiting', () => mudar({ disponivel: true, dispensada: false }));
      void worker.register().catch(() => undefined); // sem registro o app funciona igual
      dependencias.repetir(checar, INTERVALO_DA_CHECAGEM_MS);
      dependencias.aoFicarVisivel(checar);
    },
    estado: () => estado,
    assinar(ouvinte) {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
    dispensar() {
      mudar({ ...estado, dispensada: true });
    },
    atualizar() {
      if (worker === null || !estado.disponivel || atualizando) return;
      atualizando = true;
      worker.addEventListener('controlling', () => {
        if (recarregou) return;
        recarregou = true;
        dependencias.recarregar();
      });
      worker.messageSkipWaiting();
    },
  };
}
