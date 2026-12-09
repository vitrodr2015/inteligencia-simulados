import { erroDaResposta } from '../api/erro';
import type { Gerente } from '../sessao/gerente';
import { paraPagina, type PaginaDoHistorico } from './paraHistorico';

type Api = Gerente['api'];

/**
 * A chave leva a CONTA (D281): se um dia o `clear()` do logout falhar, a conta nova nunca lê o histórico da anterior. Só o id público
 * da conta: nada de token, e-mail ou nome (D239). `chaveDoHistorico` sem conta serve de prefixo para invalidar.
 */
export const chaveDoHistorico = (contaId: string) => ['historico', contaId] as const;
export const prefixoDoHistorico = ['historico'] as const;

/** O histórico muda quando o aluno inicia ou finaliza (as duas coisas o invalidam): 30 s. Nunca persistido. */
export const TEMPO_FRESCO_DO_HISTORICO_MS = 30_000;

export const TAMANHO_DA_PAGINA_DO_HISTORICO = 20;

/** O corpo veio, mas o envelope não serve (lista que não é lista, números inválidos). */
export class HistoricoInvalido extends Error {
  constructor() {
    super('O histórico recebido não é válido');
    this.name = 'HistoricoInvalido';
  }
}

/**
 * GET /tentativas (a lista do próprio aluno): o ÚNICO chamador desta rota no app (D279). Sem filtros. Passa pela lista branca antes
 * de qualquer cache ou tela. Erro HTTP vira ErroDaApi.
 */
export async function buscarPaginaDoHistorico(
  api: Api,
  pagina: number,
): Promise<PaginaDoHistorico> {
  const { data, error, response } = await api.GET('/api/v1/tentativas', {
    params: { query: { page: String(pagina), size: String(TAMANHO_DA_PAGINA_DO_HISTORICO) } },
  });
  if (data === undefined) throw erroDaResposta(error, response);
  const convertida = paraPagina(data);
  if (convertida === null) throw new HistoricoInvalido();
  return convertida;
}
