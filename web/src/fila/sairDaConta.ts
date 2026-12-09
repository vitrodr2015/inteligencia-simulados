// A DECISÃO do logout com respostas não enviadas (D274), sem React: serve ao Painel e à propriedade. Respostas ainda não enviadas
// se perdem ao sair, então: com pendentes, PERGUNTA antes e não apaga nem desloga; só `confirmou` apaga e desloga. Sem pendentes
// (ou se não deu para ler o disco) apaga o que houver (marcas, vencidos) e desloga sem perguntar. Falha do disco nunca bloqueia o logout.

export type ResultadoDaSaida =
  /** Há N respostas ainda não enviadas e o aluno não confirmou: nada foi apagado e ninguém foi deslogado. */
  { readonly tipo: 'perguntar'; readonly pendentes: number } | { readonly tipo: 'saiu' };

export interface OpcoesDaSaida {
  /** Quantas respostas `pendente` a conta tem no disco (null = a leitura falhou). */
  contarPendentes: () => Promise<number | null>;
  /** Apaga a fila e as marcas da conta inteira (nunca lança). */
  apagarFila: () => Promise<void>;
  /** O logout em si (apaga a sessão local mesmo com falha de rede, D239 a D244). */
  sair: () => Promise<void>;
  /** O aluno escolheu "Sair e perder". */
  confirmou: boolean;
}

export async function sairDaConta(opcoes: OpcoesDaSaida): Promise<ResultadoDaSaida> {
  if (!opcoes.confirmou) {
    const pendentes = await opcoes.contarPendentes();
    if (pendentes !== null && pendentes > 0) return { tipo: 'perguntar', pendentes };
  }
  await opcoes.apagarFila();
  await opcoes.sair();
  return { tipo: 'saiu' };
}
