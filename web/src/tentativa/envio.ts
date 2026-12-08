import { erroDaResposta } from '../api/erro';
import type { components } from '../api/schema';
import type { Amostra, RelogioDoServidor } from '../relogio/relogioDoServidor';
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

export type TentativaConferida = components['schemas']['TentativaResponse'];

/**
 * GET /tentativas/{id} medido para o relógio: o instante do ENVIO é anotado ANTES de pedir e a amostra (com o `Date` da
 * resposta) é devolvida junto. Usada pela conferência do 0:00 (D259). Erro HTTP vira ErroDaApi; rede e tempo esgotado propagam.
 */
export async function conferirTentativa(
  api: Gerente['api'],
  relogio: RelogioDoServidor,
  tentativaId: string,
  sinal: AbortSignal,
): Promise<{ tentativa: TentativaConferida; amostra: Amostra | null }> {
  const fecharAmostra = relogio.medir();
  const { data, error, response } = await api.GET('/api/v1/tentativas/{id}', {
    params: { path: { id: tentativaId } },
    signal: sinal,
  });
  if (data === undefined) throw erroDaResposta(error, response);
  return {
    tentativa: data,
    amostra: fecharAmostra(response, {
      tentativaId: data.id,
      tempoRestanteSegundos: data.tempoRestanteSegundos,
    }),
  };
}

/** Tempo máximo de espera do finalizar (como o logout e o refresh): passado isto, vale como falha de rede e o recuo cuida do resto. */
export const TEMPO_LIMITE_DO_FINALIZAR_MS = 10_000;

/**
 * POST /tentativas/{id}/finalizar (sem corpo, D206). Devolve a resposta INTEIRA para o mapeador, que só lê o `status`: a nota, o
 * total e o resto não chegam à tela (a 4d decide o que mostrar). Erro HTTP vira ErroDaApi; rede e tempo esgotado propagam.
 */
export async function enviarFinalizar(api: Gerente['api'], tentativaId: string): Promise<unknown> {
  const { data, error, response } = await api.POST('/api/v1/tentativas/{id}/finalizar', {
    params: { path: { id: tentativaId } },
    signal: AbortSignal.timeout(TEMPO_LIMITE_DO_FINALIZAR_MS),
  });
  if (data === undefined) throw erroDaResposta(error, response);
  return data;
}
