import { ErroDaApi } from '../api/erro';

// O ÚNICO lugar que lê `status` do erro das buscas do histórico (D279), irmão de `resultadoDaBusca`. Função pura. Decide pelo status,
// nunca pela mensagem do servidor.

export type ResultadoDoHistorico =
  /** 403: o papel desta conta não tem histórico. */
  | { readonly tipo: 'semPermissao' }
  /** 503 e 429: banco ocupado. `segundos` é o Retry-After, só para o texto (nunca laço automático). */
  | { readonly tipo: 'ocupado'; readonly segundos: number | null }
  /** Rede, 5xx, 401 que sobrou, corpo que não serve: "Tentar de novo". */
  | { readonly tipo: 'falhou' };

export function resultadoDoHistorico(erro: unknown): ResultadoDoHistorico {
  if (erro instanceof ErroDaApi) {
    if (erro.status === 403) return { tipo: 'semPermissao' };
    if (erro.status === 503 || erro.status === 429) {
      return { tipo: 'ocupado', segundos: erro.esperarSegundos };
    }
  }
  return { tipo: 'falhou' };
}
