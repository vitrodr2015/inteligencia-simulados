/** Os limiares anunciados ao leitor de tela, em segundos (Q8): 10 min, 5 min, 1 min, 30 s e o fim. Nada por segundo. */
export const LIMIARES_DE_ANUNCIO_S = [600, 300, 60, 30, 0] as const;

export interface DecisaoDeAnuncio {
  /** O limiar a anunciar agora, ou null. */
  readonly anunciar: number | null;
  readonly anunciados: ReadonlySet<number>;
}

/**
 * Decide o anúncio de um limiar. Cada limiar é anunciado UMA vez; se uma ressincronização AUMENTAR o tempo, os limiares que
 * passaram a estar abaixo do novo restante são rearmados. Na primeira vez (`primeira`), o que já tinha passado ao abrir a tela
 * não é anunciado (quem abre com 4 minutos não ouve "restam 10 minutos"). Se vários limiares foram cruzados de uma vez (aparelho
 * que dormiu), só o mais próximo do fim é anunciado.
 */
export function decidirAnuncio(
  restanteS: number,
  anunciados: ReadonlySet<number>,
  primeira = false,
): DecisaoDeAnuncio {
  const novos = new Set(anunciados);
  for (const limiar of LIMIARES_DE_ANUNCIO_S) {
    if (restanteS > limiar) novos.delete(limiar); // ainda não chegou lá (ou voltou a estar acima): rearma
  }
  const alcancados = LIMIARES_DE_ANUNCIO_S.filter(
    (limiar) => restanteS <= limiar && !novos.has(limiar),
  );
  for (const limiar of alcancados) novos.add(limiar);
  if (primeira || alcancados.length === 0) return { anunciar: null, anunciados: novos };
  return { anunciar: Math.min(...alcancados), anunciados: novos };
}
