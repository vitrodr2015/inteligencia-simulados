import { ErroDaApi } from '../api/erro';
import type { ResultadoParaTela } from './paraResultado';

// O ÚNICO lugar que lê `status` e `codigo` das buscas da tela do resultado: o GET da tentativa e o GET do resultado. Função pura,
// irmã de `resultadoDoEnvio`. Decide pelo `codigo` (e pela classe do status), nunca pela mensagem do servidor.

export type ResultadoDaBusca =
  /** O resultado já passou pela lista branca. */
  | { readonly tipo: 'carregado'; readonly resultado: ResultadoParaTela }
  /** 404 `TENTATIVA_NAO_ENCONTRADA`: não existe ou é de outro aluno (D195). */
  | { readonly tipo: 'naoEncontrado' }
  /** 409 `TENTATIVA_EM_ANDAMENTO` (D210): ainda não terminou. Nada da prova sai nesta resposta. */
  | { readonly tipo: 'emAndamento' }
  /** 403: o papel desta conta não vê resultados. */
  | { readonly tipo: 'semPermissao' }
  /** 503 e 429: banco ocupado. `segundos` é o Retry-After, só para o texto (nunca laço automático). */
  | { readonly tipo: 'ocupado'; readonly segundos: number | null }
  /** Rede, 5xx, 401 que sobrou, corpo que não serve: "Tentar de novo". */
  | { readonly tipo: 'falhou' };

function pareceResultado(entrada: unknown): entrada is ResultadoParaTela {
  return (
    typeof entrada === 'object' &&
    entrada !== null &&
    typeof (entrada as { nota?: unknown }).nota === 'number' &&
    Array.isArray((entrada as { itens?: unknown }).itens)
  );
}

function doErro(erro: ErroDaApi): ResultadoDaBusca {
  const { status, codigo } = erro;
  if (status === 404) {
    return codigo === 'TENTATIVA_NAO_ENCONTRADA' ? { tipo: 'naoEncontrado' } : { tipo: 'falhou' };
  }
  if (status === 409) {
    return codigo === 'TENTATIVA_EM_ANDAMENTO' ? { tipo: 'emAndamento' } : { tipo: 'falhou' };
  }
  if (status === 403) return { tipo: 'semPermissao' };
  // O esquema desta rota só documenta o 503 (não o 429): o 429 é tratado igual, por segurança (como no PUT, D254).
  if (status === 503 || status === 429) return { tipo: 'ocupado', segundos: erro.esperarSegundos };
  return { tipo: 'falhou' };
}

/** `entrada` é o resultado já convertido (carregado) ou o que a busca lançou. Tudo que não é da API (rede) é "falhou". */
export function resultadoDaBusca(entrada: unknown): ResultadoDaBusca {
  if (entrada instanceof ErroDaApi) return doErro(entrada);
  if (pareceResultado(entrada)) return { tipo: 'carregado', resultado: entrada };
  return { tipo: 'falhou' };
}
