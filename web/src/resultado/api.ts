import { erroDaResposta } from '../api/erro';
import type { Gerente } from '../sessao/gerente';
import { paraResultado, type ResultadoParaTela } from './paraResultado';

type Api = Gerente['api'];

/**
 * A chave leva a CONTA (defesa em profundidade, D281): se um dia o `clear()` do logout falhar, a conta nova nunca lê o resultado da
 * anterior. Só o id público da conta e o da tentativa: nada de token, e-mail ou nome (D239).
 */
export const chaveDoResultado = (contaId: string, tentativaId: string) =>
  ['resultado', contaId, tentativaId] as const;

/** Tentativa encerrada é estável (retificação e questão anulada são a D22, fora de escopo): fresco por 10 min. */
export const TEMPO_FRESCO_DO_RESULTADO_MS = 10 * 60_000;
/** Depois de sair da tela o gabarito não fica à toa na memória: 2 min. */
export const TEMPO_NA_MEMORIA_DO_RESULTADO_MS = 2 * 60_000;

/** O corpo veio, mas não serve (números inválidos ou `itens` que não é lista). */
export class ResultadoInvalido extends Error {
  constructor() {
    super('O resultado recebido não é válido');
    this.name = 'ResultadoInvalido';
  }
}

/**
 * GET /tentativas/{id}/resultado. O ÚNICO chamador desta rota no app (D277). Só deve ser chamado depois de o GET da tentativa
 * mostrar FINALIZADA ou EXPIRADA. A resposta passa pela lista branca antes de qualquer cache ou tela.
 */
export async function buscarResultado(api: Api, id: string): Promise<ResultadoParaTela> {
  const { data, error, response } = await api.GET('/api/v1/tentativas/{id}/resultado', {
    params: { path: { id } },
  });
  if (data === undefined) throw erroDaResposta(error, response);
  const resultado = paraResultado(data);
  if (resultado === null) throw new ResultadoInvalido();
  return resultado;
}
