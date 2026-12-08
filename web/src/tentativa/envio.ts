import { erroDaResposta } from '../api/erro';
import type { components } from '../api/schema';
import type { Gerente } from '../sessao/gerente';

export type RespostaSalva = components['schemas']['RespostaDaTentativaResponse'];

/**
 * PUT /tentativas/{id}/respostas/{questaoId}. O corpo leva SÓ a alternativa (uma letra de A a E, ou null para deixar em branco,
 * D200). NÃO leva `tempoGastoMs` (Q10: dado de comportamento de possíveis menores, com a decisão de LGPD, D24, pendente).
 * Erro HTTP vira ErroDaApi; falha de rede propaga.
 */
export async function enviarResposta(
  api: Gerente['api'],
  tentativaId: string,
  questaoId: string,
  alternativa: string | null,
): Promise<RespostaSalva> {
  const { data, error, response } = await api.PUT('/api/v1/tentativas/{id}/respostas/{questaoId}', {
    params: { path: { id: tentativaId, questaoId } },
    body: { alternativa },
  });
  if (data === undefined) throw erroDaResposta(error, response);
  return data;
}
