import { decidirAnuncio } from './anuncios';
import type { RelogioDoServidor } from './relogioDoServidor';

/** De quanto em quanto tempo o contador confere o relógio (só re-renderiza quando o SEGUNDO exibido muda). */
export const TIQUE_DO_CONTADOR_MS = 250;

/**
 * O tempo restante de uma tentativa, em segundos INTEIROS para baixo (nunca mostra mais do que o aluno tem), pronto para o
 * `useSyncExternalStore`. Atualiza pelo relógio do módulo (D258) a cada tique e também no `visibilitychange` (a aba que volta, o
 * aparelho que acorda) e a cada amostra nova. Também decide os anúncios (10 min, 5 min, 1 min, 30 s e o fim; Q8).
 * `null` enquanto não há amostra do servidor ou o prazo é desconhecido.
 */
export function criarTempoRestante(
  relogio: RelogioDoServidor,
  prazoMs: number | null,
  tentativaId?: string,
) {
  const calcular = (): number | null => {
    const ms = relogio.restanteMinimoMs(prazoMs, tentativaId);
    return ms === null ? null : Math.max(0, Math.floor(ms / 1000));
  };

  let valor = calcular();
  let anunciados: ReadonlySet<number> = new Set();
  let primeiraMedida = true;
  const assinantes = new Set<() => void>();
  const anunciantes = new Set<(limiar: number) => void>();
  let desligar: (() => void) | null = null;

  function tique() {
    const novo = calcular();
    if (novo !== null) {
      const decisao = decidirAnuncio(novo, anunciados, primeiraMedida);
      primeiraMedida = false;
      anunciados = decisao.anunciados;
      if (decisao.anunciar !== null) for (const aviso of [...anunciantes]) aviso(decisao.anunciar);
    }
    if (novo !== valor) {
      valor = novo;
      for (const assinante of [...assinantes]) assinante();
    }
  }

  function ligar() {
    if (desligar !== null) return;
    const intervalo = setInterval(tique, TIQUE_DO_CONTADOR_MS);
    document.addEventListener('visibilitychange', tique);
    const pararRelogio = relogio.ouvir(tique);
    desligar = () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', tique);
      pararRelogio();
    };
    tique();
  }

  function aoSaiDe() {
    if (assinantes.size === 0 && anunciantes.size === 0 && desligar !== null) {
      desligar();
      desligar = null;
    }
  }

  return {
    obter: (): number | null => valor,
    assinar(aoMudar: () => void) {
      assinantes.add(aoMudar);
      ligar();
      return () => {
        assinantes.delete(aoMudar);
        aoSaiDe();
      };
    },
    aoAnunciar(aviso: (limiar: number) => void) {
      anunciantes.add(aviso);
      ligar();
      return () => {
        anunciantes.delete(aviso);
        aoSaiDe();
      };
    },
  };
}

export type TempoRestante = ReturnType<typeof criarTempoRestante>;
