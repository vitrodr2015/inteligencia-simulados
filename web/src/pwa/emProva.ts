// A decisão "está em prova?" (D287), uma função PURA. O aviso de nova versão só aparece, e a atualização só acontece, quando NENHUMA
// destas for verdadeira. Avaliada ao MOSTRAR o aviso e de novo no CLIQUE (a prova pode ter começado entre os dois).

export interface SituacaoDeProva {
  /** Esta aba está numa rota da tentativa (a tela da prova ou a tela final, que fica na mesma rota). */
  readonly naRotaDaProva: boolean;
  /** Respostas `pendente` da conta ATUAL no disco. `null` = a leitura falhou (não sabemos: trata como "em prova"). */
  readonly respostasPendentes: number | null;
  /** Alguma aba (esta ou outra) segura ou pede a trava `prova:*` do Web Locks. Sem Web Locks é `false` (como na 5b). */
  readonly algumaTravaDeProva: boolean;
}

export function estaEmProva(situacao: SituacaoDeProva): boolean {
  return (
    situacao.naRotaDaProva ||
    situacao.respostasPendentes === null ||
    situacao.respostasPendentes > 0 ||
    situacao.algumaTravaDeProva
  );
}

/** Pode oferecer o aviso e atualizar? Só se NÃO está em prova. */
export const podeAtualizar = (situacao: SituacaoDeProva): boolean => !estaEmProva(situacao);
