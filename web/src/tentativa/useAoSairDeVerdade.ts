import { useEffect, useRef } from 'react';

/**
 * Chama `aoSair` quando o componente sai de verdade, NUNCA na montagem. O StrictMode (em desenvolvimento) roda os efeitos, roda a
 * limpeza e roda os efeitos de novo, tudo na hora de MONTAR: uma limpeza que apagasse algo apagaria cedo (D273). Aqui a limpeza só
 * MARCA a saída e a confirma numa microtarefa; se o efeito rodar de novo antes (remontagem do StrictMode), a marca cai.
 * `ativo` liga e desliga a vigilância (a tela final está na tela).
 */
export function useAoSairDeVerdade(ativo: boolean, aoSair: () => void): void {
  const ultimo = useRef(aoSair);
  const marca = useRef<symbol | null>(null);
  useEffect(() => {
    ultimo.current = aoSair;
  });
  useEffect(() => {
    if (!ativo) return;
    marca.current = null; // montou (ou remontou, no StrictMode): a saída marcada, se houve, não vale
    return () => {
      const minha = Symbol('saida');
      marca.current = minha;
      queueMicrotask(() => {
        if (marca.current === minha) ultimo.current();
      });
    };
  }, [ativo]);
}
