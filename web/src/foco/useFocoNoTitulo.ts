import { useEffect, type RefObject } from 'react';
import { useLocation } from 'react-router';

/** O foco já está em algo que o aluno está usando (campo) ou num título: nada a mover. */
export function focoEmUso(principal: HTMLElement): boolean {
  const ativo = document.activeElement;
  if (!(ativo instanceof HTMLElement) || ativo === document.body || !principal.contains(ativo)) {
    return false;
  }
  if (ativo.matches('input, textarea, select, [contenteditable="true"]')) return true;
  return ativo.matches('h1, h2, h3, [tabindex="-1"]'); // a tela já levou o foco ao seu título
}

const LIMITE_MS = 8000;

/**
 * Ao ABRIR uma tela (mudança de rota, nunca no primeiro desenho da página, para o "Pular para o conteúdo" seguir sendo o primeiro Tab),
 * o foco vai ao título principal (h1) dela, uma vez (D290). O título pode aparecer depois (a prova carrega antes de mostrá-lo), por isso
 * se observa o conteúdo até ele existir. Desiste, sem tirar o foco de ninguém, se o aluno já mexeu (tecla ou toque), se o foco já está
 * num campo ou num título, ou passado o limite. Telas que já focam o próprio título (resultado, histórico, tela final) não mudam.
 */
export function useFocoNoTitulo(principal: RefObject<HTMLElement | null>) {
  const { key } = useLocation();
  useEffect(() => {
    // A entrada inicial do histórico tem a chave 'default': é a página recém-aberta, onde o primeiro Tab é o "Pular". Seguro no StrictMode.
    if (key === 'default') return;
    const raiz = principal.current;
    if (raiz === null) return;

    let encerrado = false;
    const observador = new MutationObserver(() => tentar());
    function parar() {
      encerrado = true;
      observador.disconnect();
      document.removeEventListener('keydown', parar, true);
      document.removeEventListener('pointerdown', parar, true);
      clearTimeout(temporizador);
    }
    const temporizador = setTimeout(parar, LIMITE_MS);
    function tentar() {
      if (encerrado || raiz === null) return;
      const titulo = raiz.querySelector<HTMLElement>('h1');
      if (titulo === null) return; // ainda carregando
      if (!focoEmUso(raiz)) {
        if (!titulo.hasAttribute('tabindex')) titulo.setAttribute('tabindex', '-1');
        titulo.focus();
      }
      parar();
    }

    tentar();
    if (encerrado) return;
    observador.observe(raiz, { childList: true, subtree: true });
    document.addEventListener('keydown', parar, true);
    document.addEventListener('pointerdown', parar, true);
    return parar;
  }, [key, principal]);
}
