// Quem tem um lote de gravação em memória se registra aqui; o logout pede a TODOS que gravem já, antes de contar o que está pendente
// no disco (D274, melhor esforço). Não guarda dado nenhum: só funções.
const gravadores = new Set<() => Promise<void>>();

/** Registra um gravador de lote. Devolve a função que o tira (a fila que sai de cena). */
export function registrarGravador(gravar: () => Promise<void>): () => void {
  gravadores.add(gravar);
  return () => {
    gravadores.delete(gravar);
  };
}

/** Manda gravar já o lote de todas as filas abertas e espera terminarem (melhor esforço: uma falha não impede as outras). */
export async function gravarTodosOsLotes(): Promise<void> {
  await Promise.allSettled([...gravadores].map((gravar) => gravar()));
}
