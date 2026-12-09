/** Contraste WCAG 2.x entre duas cores #rrggbb (função PURA, sem biblioteca). Usada só pelo teste de contraste dos tokens (D290). */

function canal(valor: number): number {
  const c = valor / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Converte "#rrggbb" em [r, g, b]. Lança erro para qualquer outro formato (o teste quer saber). */
export function lerCor(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (m === null) throw new Error(`Cor inválida (esperado #rrggbb): ${hex}`);
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

export function luminanciaRelativa(hex: string): number {
  const [r, g, b] = lerCor(hex);
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Razão de contraste de 1 (iguais) a 21 (preto sobre branco). A ordem das cores não importa. */
export function razaoDeContraste(a: string, b: string): number {
  const la = luminanciaRelativa(a);
  const lb = luminanciaRelativa(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
