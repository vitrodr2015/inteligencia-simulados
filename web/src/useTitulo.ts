import { useEffect } from 'react';
import { textos } from './textos';

/** Põe o título da aba (leitores de tela anunciam a troca de página por ele). */
export function useTitulo(titulo: string) {
  useEffect(() => {
    document.title = `${titulo} | ${textos.app.nome}`;
  }, [titulo]);
}
