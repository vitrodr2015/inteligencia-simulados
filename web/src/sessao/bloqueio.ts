/** Executa `tarefa` com exclusão mútua pelo `nome`: uma de cada vez. */
export type Bloqueio = <T>(nome: string, tarefa: () => Promise<T>) => Promise<T>;

/** O que usamos do navigator.locks (Web Locks API). */
export type Gerenciador = Pick<LockManager, 'request'>;

/**
 * Um refresh por vez entre as ABAS (CLAUDE.md, regra 4; D240): com Web Locks o navegador garante a exclusão entre abas e
 * janelas da mesma origem. SEM navigator.locks (navegador antigo, jsdom), cai numa exclusão mútua DENTRO da aba: protege
 * contra duas renovações na mesma aba, mas NÃO entre abas. Nesse caso a proteção entre abas é só a releitura do refresh e a
 * regra dos ~20 s (D241), que o chamador faz do mesmo jeito.
 */
export function criarBloqueio(gerenciador?: Gerenciador): Bloqueio {
  if (gerenciador) {
    return async (nome, tarefa) => await gerenciador.request(nome, { mode: 'exclusive' }, tarefa);
  }
  // Fallback: uma fila de promessas por nome.
  const filas = new Map<string, Promise<unknown>>();
  return (nome, tarefa) => {
    const anterior = filas.get(nome) ?? Promise.resolve();
    // A tarefa seguinte roda quando a anterior termina, com sucesso ou com erro.
    const execucao = anterior.then(tarefa, tarefa);
    const fim = execucao.catch(() => undefined);
    filas.set(nome, fim);
    void fim.then(() => {
      if (filas.get(nome) === fim) filas.delete(nome);
    });
    return execucao;
  };
}

/** O gerenciador do navegador, se existir (navigator.locks). */
export function gerenciadorDoNavegador(): Gerenciador | undefined {
  return typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks
    ? navigator.locks
    : undefined;
}
