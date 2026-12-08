import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { enviarResposta } from './envio';
import type { EventoDaFila, FilaDeRespostas } from './FilaDeRespostas';
import { criarFilaEmMemoria } from './filaEmMemoria';

/**
 * A fila de respostas desta tela (D254). Cria a fila uma vez por tentativa, liga o re-desenho a cada mudança dela e, o mais
 * importante (D257), PARA tudo e descarta o que só estava em memória quando a sessão termina aqui ou em outra aba, quando a
 * conta muda ou quando a tela sai.
 */
export function useFilaDeRespostas({
  contaId,
  tentativaId,
  aoEvento,
}: {
  contaId: string;
  tentativaId: string;
  aoEvento: (evento: EventoDaFila) => void;
}): FilaDeRespostas {
  const { api, aoEncerrar, contaAtual } = useAutenticacao();
  const [fila] = useState(() =>
    criarFilaEmMemoria({
      contaId,
      tentativaId,
      contaAtual,
      enviar: (questaoId, alternativa) => enviarResposta(api, tentativaId, questaoId, alternativa),
    }),
  );
  useSyncExternalStore(fila.ouvir, fila.obterVersao);
  useEffect(() => {
    fila.definirAoEvento(aoEvento);
  });

  useEffect(() => {
    fila.reabrir(); // sob o StrictMode o efeito roda, desmonta e roda de novo
    const parar = aoEncerrar(() => fila.descarregar());
    return () => {
      parar();
      fila.descarregar();
    };
  }, [fila, aoEncerrar]);

  return fila;
}
