import type { FilaDeRespostas } from './FilaDeRespostas';

// A CONFERÊNCIA AO ABRIR "Finalizar prova" (D265). Compara SÓ o que a tela tem como confirmado ("salva", ou sem registro) com as
// `respostas[]` que o GET devolveu. Função pura: quem decide o que fazer com a diferença é o aluno.

export interface RespostaDoServidor {
  readonly questaoId: string;
  readonly alternativa: string | null;
}

/** Uma questão em que a tela e o servidor discordam. */
export interface Diferenca {
  readonly questaoId: string;
  /** O que o SERVIDOR tem: a letra, `null` (em branco) ou `undefined` (nenhuma resposta). */
  readonly doServidor: string | null | undefined;
  /** O que a tela tinha como salvo quando a conferência foi feita (para não adotar o que mudou desde então). */
  readonly daTela: string | null | undefined;
}

/** O valor que a TELA considera confirmado, ou `'ignorar'` quando a questão tem resposta ainda não confirmada (nunca é diferença). */
function confirmadoNaTela(
  fila: FilaDeRespostas,
  questaoId: string,
): string | null | undefined | 'ignorar' {
  const info = fila.estadoDe(questaoId);
  switch (info.estado) {
    case 'vazia':
      return undefined;
    case 'salva':
      return info.escolha;
    default:
      return 'ignorar'; // pendente, enviando, erro e não contada: nunca contam como diferença
  }
}

export function compararComOServidor(
  fila: FilaDeRespostas,
  questaoIds: readonly string[],
  doServidor: readonly RespostaDoServidor[],
): Diferenca[] {
  const porQuestao = new Map(doServidor.map((r) => [r.questaoId, r.alternativa]));
  const diferencas: Diferenca[] = [];
  for (const questaoId of questaoIds) {
    const daTela = confirmadoNaTela(fila, questaoId);
    if (daTela === 'ignorar') continue;
    const noServidor = porQuestao.has(questaoId) ? porQuestao.get(questaoId) : undefined;
    if (daTela !== noServidor) diferencas.push({ questaoId, doServidor: noServidor, daTela });
  }
  return diferencas;
}

/** Só as diferenças que AINDA valem agora: a escolha confirmada da tela é a mesma de quando se comparou (nada mudou no meio). */
export function aindaAdotaveis(
  fila: FilaDeRespostas,
  diferencas: readonly Diferenca[],
): Diferenca[] {
  return diferencas.filter((diferenca) => {
    const agora = confirmadoNaTela(fila, diferenca.questaoId);
    return agora !== 'ignorar' && agora === diferenca.daTela;
  });
}
