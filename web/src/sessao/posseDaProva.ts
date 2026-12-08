import type { Gerenciador } from './bloqueio';

// UMA aba por prova (fatia 5b, D270). Duas abas com a mesma prova teriam duas filas, dois fins do tempo e duas escritas no mesmo
// registro do disco. Com Web Locks o navegador garante a exclusão entre abas e janelas da mesma origem; o lock se chama
// `prova:<contaId>:<tentativaId>` (a CONTA entra no nome: duas contas no mesmo navegador não disputam).
//
// SEM `navigator.locks` (navegador antigo, jsdom) NÃO há proteção: a posse devolve `dona` na hora e SEM aviso para o aluno. A
// segurança dura continua sendo o servidor (o PUT é idempotente e a última escolha vence). Não existe fallback por canal nem por
// batimento. Também não há botão para "roubar" o lock.

export type EstadoDaPosse =
  /** Ainda não se sabe (o primeiro pedido, sem esperar, está em andamento). */
  | 'verificando'
  /** Esta aba é a dona: segura o lock até `liberar()`. */
  | 'dona'
  /** Outra aba é a dona: esta espera numa fila e assume sozinha quando ela sair. */
  | 'outra'
  /** Esta aba soltou o lock (tela final, saída da tela, logout...): não tem mais posse e não pede de novo. */
  | 'liberada';

/** O nome do lock de uma prova: a conta e a tentativa. */
export const nomeDoLockDaProva = (contaId: string, tentativaId: string) =>
  `prova:${contaId}:${tentativaId}`;

export interface PosseDaProva {
  estado(): EstadoDaPosse;
  /** Esta aba já esteve em `outra` e depois virou `dona` (para o aviso "Esta aba assumiu a prova"). */
  assumiu(): boolean;
  /** Avisa a cada mudança de estado. Devolve a função que cancela. */
  ouvir(aoMudar: () => void): () => void;
  /** Começa (ou recomeça, depois de `liberar`) a disputa pelo lock. Idempotente enquanto a disputa estiver de pé. */
  adquirir(): void;
  /**
   * Solta o lock se o tem E CANCELA o pedido que estiver na fila: um pedido esquecido, concedido depois de a aba sair, seguraria o
   * lock para sempre. Chamar duas vezes é inofensivo.
   */
  liberar(): void;
}

/**
 * A posse de UMA prova (conta + tentativa). Sem `gerenciador` (sem Web Locks) a aba é `dona` na hora, sem proteção e sem aviso.
 * Cada `adquirir()` começa uma disputa NOVA (o StrictMode monta, desmonta e monta de novo): uma disputa antiga que já foi
 * liberada nunca muda o estado da nova.
 */
export function criarPosseDaProva(
  gerenciador: Gerenciador | undefined,
  contaId: string,
  tentativaId: string,
): PosseDaProva {
  const nome = nomeDoLockDaProva(contaId, tentativaId);
  let estado: EstadoDaPosse = 'verificando';
  let assumiu = false;
  let versaoDaDisputa = 0;
  let disputando = false;
  let soltarAtual: (() => void) | null = null;
  let cancelarFila: (() => void) | null = null;
  const ouvintes = new Set<() => void>();

  function mudar(proximo: EstadoDaPosse) {
    if (estado === proximo) return;
    estado = proximo;
    for (const ouvinte of [...ouvintes]) ouvinte();
  }

  return {
    estado: () => estado,
    assumiu: () => assumiu,
    ouvir(aoMudar) {
      ouvintes.add(aoMudar);
      return () => ouvintes.delete(aoMudar);
    },

    adquirir() {
      if (disputando) return; // a disputa já está de pé (dona, esperando ou verificando)
      disputando = true;
      versaoDaDisputa += 1;
      const disputa = versaoDaDisputa;
      const vale = () => disputa === versaoDaDisputa;
      assumiu = false;
      if (gerenciador === undefined) {
        mudar('dona'); // sem Web Locks: sem proteção, sem aviso
        return;
      }
      mudar('verificando');

      /** Segura o lock (uma promessa pendente) até `liberar()`; se a disputa já não vale, solta na hora. */
      const segurar = async () => {
        if (!vale()) return;
        if (estado === 'outra') assumiu = true;
        mudar('dona');
        await new Promise<void>((resolver) => {
          soltarAtual = resolver;
        });
      };

      let indisponivel = false;
      void gerenciador
        .request(nome, { ifAvailable: true }, async (lock) => {
          if (lock === null) {
            indisponivel = true;
            return;
          }
          await segurar();
        })
        .then(() => {
          if (!indisponivel || !vale()) return;
          // Outra aba é a dona: esta espera numa fila CANCELÁVEL e assume sozinha quando o lock for concedido.
          mudar('outra');
          const controlador = new AbortController();
          cancelarFila = () => controlador.abort();
          void gerenciador
            .request(nome, { mode: 'exclusive', signal: controlador.signal }, segurar)
            .catch(() => undefined); // o cancelamento rejeita com AbortError: é o esperado
        })
        .catch(() => {
          // O navegador recusou o pedido (contexto inseguro, por exemplo): sem lock não há proteção; a aba segue como dona.
          if (vale() && estado === 'verificando') mudar('dona');
        });
    },

    liberar() {
      disputando = false;
      versaoDaDisputa += 1; // invalida qualquer concessão que ainda chegue depois
      cancelarFila?.();
      cancelarFila = null;
      soltarAtual?.();
      soltarAtual = null;
      mudar('liberada');
    },
  };
}
