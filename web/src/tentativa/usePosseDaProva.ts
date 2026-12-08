import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { criarPosseDaProva, type PosseDaProva } from '../sessao/posseDaProva';

/**
 * A posse da prova desta aba (D270): disputa o lock `prova:<contaId>:<tentativaId>` ao montar e o SOLTA (e cancela o pedido da fila) ao
 * desmontar, ao trocar de conta ou de tentativa (o nome do lock muda: o antigo é solto e o novo é pedido) e quando a sessão acaba
 * (logout ou perda). O StrictMode monta, desmonta e monta de novo: cada montagem faz uma disputa nova e a anterior é solta antes.
 * Sem `contaId` conhecido (sessão perdida) não se pede lock nenhum.
 */
export function usePosseDaProva(contaId: string, tentativaId: string): PosseDaProva {
  const { gerenciadorDeProva, aoEncerrar } = useAutenticacao();
  // Criar a posse não tem efeito colateral (o pedido do lock só acontece no efeito abaixo).
  const posse = useMemo(
    () => criarPosseDaProva(gerenciadorDeProva, contaId, tentativaId),
    [gerenciadorDeProva, contaId, tentativaId],
  );
  useSyncExternalStore(posse.ouvir, posse.estado);

  useEffect(() => {
    if (contaId === '') return;
    posse.adquirir();
    const parar = aoEncerrar(() => posse.liberar()); // logout, perda de sessão ou outra conta
    return () => {
      parar();
      posse.liberar();
    };
  }, [posse, contaId, aoEncerrar]);

  return posse;
}
