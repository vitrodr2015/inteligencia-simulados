import { createContext, useContext, type ReactNode } from 'react';
import { servicoReal } from './instancia';
import type { ServicoDeAtualizacao } from './servicoDeAtualizacao';

const Contexto = createContext<ServicoDeAtualizacao>(servicoReal);

/** `servico` só é passado nos testes (um serviço de mentira); no app vale o real. */
export function ProvedorDoServico({
  servico,
  children,
}: {
  servico?: ServicoDeAtualizacao;
  children: ReactNode;
}) {
  return <Contexto.Provider value={servico ?? servicoReal}>{children}</Contexto.Provider>;
}

export const useServicoDeAtualizacao = (): ServicoDeAtualizacao => useContext(Contexto);
