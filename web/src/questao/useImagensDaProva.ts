import { useEffect, useState, useSyncExternalStore } from 'react';
import { criarCarregadorDeImagens, type EstadoDaImagem, type OpcoesDoCarregador } from './imagens';

/**
 * Pré-carrega as imagens da prova assim que a tentativa abre (D251), no máximo 3 por vez. NÃO bloqueia nada: a questão sem
 * imagem abre na hora e a com imagem mostra o estado da imagem dela. `opcoes` só é lido na criação (os testes trocam a Image).
 */
export function useImagensDaProva(
  urls: readonly (string | null)[],
  opcoes?: OpcoesDoCarregador,
): { estadoDe: (url: string) => EstadoDaImagem; tentarDeNovo: (url: string) => void } {
  const [carregador] = useState(() => criarCarregadorDeImagens(opcoes));
  useSyncExternalStore(carregador.assinar, carregador.obterVersao);

  const chave = JSON.stringify(urls.filter((url): url is string => url !== null));
  useEffect(() => {
    for (const url of JSON.parse(chave) as string[]) carregador.carregar(url);
    return () => carregador.descartar();
  }, [carregador, chave]);

  return { estadoDe: carregador.estadoDe, tentarDeNovo: carregador.tentarDeNovo };
}
