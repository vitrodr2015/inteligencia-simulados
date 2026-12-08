import type { MotivoDeEncerramento } from './resultadoDoEnvio';

// A interface da fila de respostas (D254). A tela só conhece isto; a fatia 5 troca a implementação em memória por uma fila em
// IndexedDB com coalescência por questão, sem mexer na tela.

export type EstadoDaQuestao = 'vazia' | 'pendente' | 'enviando' | 'salva' | 'erro' | 'naoContada';

export type MotivoDoErro =
  'rede' | 'servidor' | 'limite' | 'ocupado' | 'rejeitada' | 'permissao' | 'sessao' | 'questao';

export interface InfoDaQuestao {
  readonly estado: EstadoDaQuestao;
  /** A escolha atual do aluno: `undefined` = nenhuma, `null` = deixada em branco, ou a letra. */
  readonly escolha: string | null | undefined;
  readonly motivoDoErro: MotivoDoErro | null;
  /** Em quantos segundos o reenvio automático acontece (só em `erro` com reenvio agendado). */
  readonly reenviaEmSegundos: number | null;
  /** Só em `naoContada`: por que não contou. */
  readonly motivoDoEncerramento: MotivoDeEncerramento | null;
}

export type EventoDaFila =
  | { readonly tipo: 'encerrada'; readonly motivo: MotivoDeEncerramento | null }
  | { readonly tipo: 'questaoDesconhecida' }
  | { readonly tipo: 'tentativaDesconhecida' };

export interface FilaDeRespostas {
  /** O aluno escolheu (letra) ou deixou em branco (null). Salva ao escolher, sem botão "Salvar" (Q11). */
  registrar(questaoId: string, alternativa: string | null): void;
  estadoDe(questaoId: string): InfoDaQuestao;
  /** Questões com resposta ainda NÃO confirmada pelo servidor (pendente, enviando ou com erro). */
  pendentes(): readonly string[];
  /** Para qualquer envio e descarta o que estava só em memória. */
  descarregar(): void;
  /** Avisa a cada mudança. Devolve a função que cancela. */
  ouvir(aoMudar: () => void): () => void;

  // Extensões da fatia 4b.
  /** Preenche SÓ as questões sem escolha local com o que o servidor já confirmou (`respostas[]` do GET). */
  restaurar(respostas: readonly { questaoId: string; alternativa: string | null }[]): void;
  /** Reenvia já (um "Tentar agora"), sem esperar o reenvio agendado. Sem argumento: todas as que estão com erro. */
  tentarAgora(questaoId?: string): void;
  /** A tentativa terminou: trava tudo, para os reenvios e marca o que não chegou como "não contada". */
  encerrar(motivo: MotivoDeEncerramento | null): void;
  /** `null` enquanto a tentativa segue aberta. */
  encerramento(): { readonly motivo: MotivoDeEncerramento | null } | null;
  /**
   * O 0:00 chegou e a conferência decidiu seguir (D259): trava a ENTRADA (novos `registrar` são ignorados) e dispara já o envio de
   * tudo que está pendente ou com erro, como um "Tentar agora". NÃO marca nada como "não contada": isso só vem do servidor, pelo
   * 409 ou pelo GET (`encerrar`). Não existe "destravar".
   */
  travar(): void;
  travada(): boolean;
  /** Resolve quando nada mais aguarda confirmação do servidor, ou quando o limite vence (o que vier primeiro). */
  aguardarEnvios(limiteMs: number): Promise<void>;
  /** O aluno já escolheu alguma coisa NESTA tela? (O que veio do servidor, por `restaurar`, não conta.) */
  temEscolhaLocal(): boolean;
  /**
   * "Ver o que está salvo" (D265): adota o valor do SERVIDOR como "salva" nas questões dadas (`undefined` = o servidor não tem
   * resposta). NUNCA sobrescreve escolha pendente, em envio ou com erro: essas ficam como estão.
   */
  adotarDoServidor(
    respostas: readonly { questaoId: string; alternativa: string | null | undefined }[],
  ): void;
  /** Para o useSyncExternalStore. */
  obterVersao(): number;
}
