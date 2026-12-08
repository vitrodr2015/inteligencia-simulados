import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { conferirTentativa, enviarFinalizar } from './envio';
import type { FilaDeRespostas } from './FilaDeRespostas';
import { criarFinalizador } from './finalizar';
import { criarFimDoTempo, type FimDoTempo } from './fimDoTempo';
import type { MotivoDeEncerramento } from './resultadoDoEnvio';

/** A sequência do 0:00 desta tela (D259): cria o finalizador e a sequência uma vez e para tudo ao sair. */
export function useFimDoTempo({
  contaId,
  tentativaId,
  fila,
  aoTerminar,
}: {
  contaId: string;
  tentativaId: string;
  fila: FilaDeRespostas;
  aoTerminar: (motivo: MotivoDeEncerramento | null) => void;
}): FimDoTempo {
  const { api, relogio, contaAtual, aoEncerrar } = useAutenticacao();
  const [fim] = useState(() =>
    criarFimDoTempo({
      relogio,
      fila,
      conferir: (sinal) => conferirTentativa(api, relogio, tentativaId, sinal),
      finalizador: criarFinalizador({
        contaId,
        contaAtual,
        enviar: () => enviarFinalizar(api, tentativaId),
      }),
      aoTerminar: () => undefined,
    }),
  );
  useSyncExternalStore(fim.ouvir, fim.obterVersao);
  useEffect(() => {
    fim.definirAoTerminar(aoTerminar);
  });

  useEffect(() => {
    fim.reabrir();
    const parar = aoEncerrar(() => fim.parar()); // sessão terminou ou a conta mudou: nada mais sai (D257)
    return () => {
      parar();
      fim.parar();
    };
  }, [fim, aoEncerrar]);

  return fim;
}
