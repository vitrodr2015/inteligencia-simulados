import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { criarFilaPersistente, type FilaPersistente } from '../fila/filaPersistente';
import { enviarResposta } from './envio';
import type { EventoDaFila } from './FilaDeRespostas';

/**
 * A fila de respostas desta tela (D254, D268 e D269): em memória E em disco. Cria a fila uma vez por tentativa, liga o re-desenho a
 * cada mudança dela e do disco, LÊ o disco antes de liberar a tela (D271), grava o lote ao sair da página (pagehide e
 * visibilitychange oculto, melhor esforço) e, o mais importante (D257), PARA tudo e esvazia a MEMÓRIA quando a sessão termina aqui
 * ou em outra aba, quando a conta muda ou quando a tela sai. O disco só é apagado por quem decide isso (a 5c).
 */
export function useFilaDeRespostas({
  contaId,
  tentativaId,
  aoEvento,
  prazoEm,
}: {
  contaId: string;
  tentativaId: string;
  aoEvento: (evento: EventoDaFila) => void;
  /** O `prazoEm` da tentativa em ms (validade dos registros), ou null enquanto não se sabe. */
  prazoEm: () => number | null;
}): FilaPersistente {
  const { api, aoEncerrar, contaAtual, armazenamentoDaFila, temposDaFila, agora } =
    useAutenticacao();
  const [fila] = useState(() =>
    criarFilaPersistente({
      contaId,
      tentativaId,
      contaAtual,
      enviar: (questaoId, alternativa) => enviarResposta(api, tentativaId, questaoId, alternativa),
      armazenamento: armazenamentoDaFila,
      prazoEm,
      agora,
      tempos: temposDaFila,
    }),
  );
  useSyncExternalStore(fila.ouvir, fila.obterVersao);
  useSyncExternalStore(fila.ouvirEstadoDoDisco, fila.versaoDoDisco);
  useEffect(() => {
    fila.definirAoEvento(aoEvento);
  });

  useEffect(() => {
    fila.reabrir(); // sob o StrictMode o efeito roda, desmonta e roda de novo
    void fila.recarregar(); // lê o disco ANTES de a tela fazer o primeiro GET
    const gravar = () => fila.gravarJa();
    const aoOcultar = () => {
      if (document.visibilityState === 'hidden') fila.gravarJa();
    };
    window.addEventListener('pagehide', gravar);
    document.addEventListener('visibilitychange', aoOcultar);
    const parar = aoEncerrar(() => {
      fila.gravarJa();
      fila.descarregar();
    });
    return () => {
      window.removeEventListener('pagehide', gravar);
      document.removeEventListener('visibilitychange', aoOcultar);
      parar();
      fila.gravarJa();
      fila.descarregar();
    };
  }, [fila, aoEncerrar]);

  return fila;
}
