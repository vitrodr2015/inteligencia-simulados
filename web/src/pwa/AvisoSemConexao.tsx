import { useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { ehRotaDaProva } from '../rotas';
import { textos } from '../textos';
import estilos from './Avisos.module.css';

function assinar(aoMudar: () => void): () => void {
  window.addEventListener('online', aoMudar);
  window.addEventListener('offline', aoMudar);
  return () => {
    window.removeEventListener('online', aoMudar);
    window.removeEventListener('offline', aoMudar);
  };
}

/**
 * A faixa "sem conexão" (D288): só uma DICA, pelo `online`/`offline` do navegador (que pode errar). Não decide nada, não bloqueia nada e
 * não substitui as telas de erro: quem decide é a resposta da API. Não rouba o foco; o `role="status"` só muda quando a conexão muda.
 */
export function AvisoSemConexao() {
  const online = useSyncExternalStore(
    assinar,
    () => navigator.onLine,
    () => true,
  );
  const naProva = ehRotaDaProva(useLocation().pathname);
  const t = textos.pwa.conexao;
  if (online) return null; // sem aviso, nada é renderizado (nenhuma região vazia)
  return (
    <p role="status" className={estilos.aviso}>
      {naProva ? t.foraNaProva : t.fora}
    </p>
  );
}
