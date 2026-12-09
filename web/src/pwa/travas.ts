// A leitura das travas `prova:*` do Web Locks (D287): é a fonte da verdade para "há prova aberta em alguma aba" (a 5b). Este módulo só
// LÊ (`query`): nunca pede, rouba nem solta trava.

interface InfoDeTrava {
  readonly name?: string | null;
}
interface ConsultaDeTravas {
  query?: () => Promise<{
    readonly held?: readonly InfoDeTrava[];
    readonly pending?: readonly InfoDeTrava[];
  }>;
}

const PREFIXO_DA_PROVA = 'prova:';

/**
 * Alguma trava `prova:*` está mantida ou pedida? `gerenciador` é o `LockManager` do app (ou um falso nos testes). Sem `query` (sem Web
 * Locks) devolve `false`, como a 5b (sem Web Locks não há essa proteção). Se a consulta FALHAR, devolve `true` (na dúvida, não atualiza).
 */
export async function algumaTravaDeProva(gerenciador: unknown): Promise<boolean> {
  const consulta = (gerenciador as ConsultaDeTravas | null | undefined)?.query;
  if (typeof consulta !== 'function') return false;
  try {
    const estado = await consulta.call(gerenciador);
    return [...(estado.held ?? []), ...(estado.pending ?? [])].some((trava) =>
      (trava.name ?? '').startsWith(PREFIXO_DA_PROVA),
    );
  } catch {
    return true;
  }
}
