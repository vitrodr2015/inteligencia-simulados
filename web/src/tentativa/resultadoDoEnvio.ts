import { ErroDaApi } from '../api/erro';
import type { components } from '../api/schema';

// O ÚNICO lugar que lê `status` e `codigo` de uma resposta de PUT de resposta (D254 e D255). Função pura: recebe o que o envio
// devolveu (a resposta salva) ou o erro que ele lançou e devolve o que a fila deve fazer. Decide sempre pelo `codigo` (e pela
// classe do status), nunca pela mensagem do servidor.

export type MotivoDeEncerramento = 'FINALIZADA' | 'EXPIRADA';

export type ResultadoDoEnvio =
  /** 200. NÃO leva o que o servidor devolveu: a saída é igual para certa e errada (D205) e nunca é mostrada como correção. */
  | { readonly tipo: 'salva' }
  /** 409 `TENTATIVA_ENCERRADA` (D202): `motivo` vem de `detalhes.motivo`, ou null se não veio um dos dois valores. */
  | { readonly tipo: 'encerrada'; readonly motivo: MotivoDeEncerramento | null }
  /** Vale tentar de novo: rede, 5xx, 429 e 503. `segundos` é o Retry-After, quando veio. */
  | {
      readonly tipo: 'tentarDepois';
      readonly segundos: number | null;
      readonly motivo: 'rede' | 'servidor' | 'limite' | 'ocupado';
    }
  /** 400 e qualquer outro 4xx inesperado: defeito do cliente. Não adianta repetir. */
  | { readonly tipo: 'rejeitada'; readonly codigo: string | null }
  /** 404 `QUESTAO_NAO_ENCONTRADA`: a questão não é desta tentativa. */
  | { readonly tipo: 'questaoDesconhecida' }
  /** 404 `TENTATIVA_NAO_ENCONTRADA`: inexistente ou de outro aluno (D195). */
  | { readonly tipo: 'tentativaDesconhecida' }
  /** 403: o papel desta conta não pode responder. */
  | { readonly tipo: 'semPermissao' }
  /** 401 que sobrou depois de o middleware (D242) renovar e repetir: a sessão acabou; o gerente avisa por `aoEncerrar`. */
  | { readonly tipo: 'semSessao' };

function motivoDoDetalhe(erro: ErroDaApi): MotivoDeEncerramento | null {
  const motivo = erro.detalhes.motivo;
  return motivo === 'FINALIZADA' || motivo === 'EXPIRADA' ? motivo : null;
}

function doErro(erro: ErroDaApi): ResultadoDoEnvio {
  const { status, codigo } = erro;
  if (status === 409) {
    return codigo === 'TENTATIVA_ENCERRADA'
      ? { tipo: 'encerrada', motivo: motivoDoDetalhe(erro) }
      : { tipo: 'rejeitada', codigo };
  }
  if (status === 404) {
    if (codigo === 'QUESTAO_NAO_ENCONTRADA') return { tipo: 'questaoDesconhecida' };
    if (codigo === 'TENTATIVA_NAO_ENCONTRADA') return { tipo: 'tentativaDesconhecida' };
    return { tipo: 'rejeitada', codigo };
  }
  if (status === 401) return { tipo: 'semSessao' };
  if (status === 403) return { tipo: 'semPermissao' };
  // O esquema do PUT de resposta só documenta o 503 (não o 429): o 429 é tratado igual ao 503, por segurança.
  if (status === 429)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'limite' };
  if (status === 503)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'ocupado' };
  if (status >= 500)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'servidor' };
  return { tipo: 'rejeitada', codigo };
}

function pareceRespostaSalva(entrada: unknown): boolean {
  return (
    typeof entrada === 'object' &&
    entrada !== null &&
    typeof (entrada as { questaoId?: unknown }).questaoId === 'string' &&
    'alternativa' in entrada
  );
}

/** `entrada` é a resposta salva (200) ou o que o envio lançou. Tudo que não é da API (falha de rede, tempo esgotado) é rede. */
export function resultadoDoEnvio(entrada: unknown): ResultadoDoEnvio {
  if (entrada instanceof ErroDaApi) return doErro(entrada);
  if (pareceRespostaSalva(entrada)) return { tipo: 'salva' };
  return { tipo: 'tentarDepois', segundos: null, motivo: 'rede' };
}

// ---------------------------------------------------------------------------------------------------------------------
// O finalizar (POST /tentativas/{id}/finalizar): o MESMO mapeador puro, o único lugar que lê status e codigo (D254, D260).
// ---------------------------------------------------------------------------------------------------------------------

export type StatusFinal = 'FINALIZADA' | 'EXPIRADA';

/**
 * O que a tela final mostra do 200 do finalizar (D263): SÓ estes cinco números, por LISTA BRANCA (nomes e tipos vêm do esquema
 * gerado). Qualquer outro campo do corpo (gabarito, explicação, "correta", itens...) é ignorado, mesmo que um servidor hostil o envie.
 */
export type NotaDaTentativa = Pick<
  components['schemas']['TentativaFinalizadaResponse'],
  'nota' | 'total' | 'acertos' | 'erros' | 'emBranco'
>;

export type ResultadoDoFinalizar =
  /**
   * 200. `status` é o lido do CORPO (nunca presumido FINALIZADA só porque veio 200); `nota` é a lista branca, ou null se o status
   * não é conhecido ou algum dos cinco números não é um inteiro válido.
   */
  | {
      readonly tipo: 'finalizada';
      readonly status: StatusFinal;
      readonly nota: NotaDaTentativa | null;
    }
  /**
   * 200 cujo `status` NÃO é FINALIZADA nem EXPIRADA (nulo, desconhecido ou EM_ANDAMENTO): a tentativa NÃO está encerrada (D267). A tela
   * segue com a prova à mostra, o aviso e o "Tentar de novo".
   */
  | { readonly tipo: 'naoEncerrada' }
  /**
   * 409 `TENTATIVA_ENCERRADA`: a tentativa já estava encerrada, o que NÃO é erro. O contrato não prevê 409 no finalizar (D207: o
   * finalizar de tentativa encerrada devolve 200 com o mesmo corpo), mas se vier é tratado assim, por segurança.
   */
  | { readonly tipo: 'jaEncerrada'; readonly motivo: MotivoDeEncerramento | null }
  | {
      readonly tipo: 'tentarDepois';
      readonly segundos: number | null;
      readonly motivo: 'rede' | 'servidor' | 'limite' | 'ocupado';
    }
  | { readonly tipo: 'tentativaDesconhecida' }
  | { readonly tipo: 'semPermissao' }
  | { readonly tipo: 'semSessao' }
  | { readonly tipo: 'rejeitada'; readonly codigo: string | null };

function statusDoCorpo(entrada: unknown): StatusFinal | null | undefined {
  if (typeof entrada !== 'object' || entrada === null) return undefined;
  const { id, status } = entrada as { id?: unknown; status?: unknown };
  if (typeof id !== 'string' || (typeof status !== 'string' && status !== null)) return undefined;
  return status === 'FINALIZADA' || status === 'EXPIRADA' ? status : null;
}

function inteiroValido(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0;
}

/** A LISTA BRANCA: copia só nota, total, acertos, erros e emBranco; o resto do corpo nunca sai daqui. */
function notaDoCorpo(corpo: unknown): NotaDaTentativa | null {
  const { nota, total, acertos, erros, emBranco } = corpo as Record<string, unknown>;
  if (
    !inteiroValido(nota) ||
    !inteiroValido(total) ||
    !inteiroValido(acertos) ||
    !inteiroValido(erros) ||
    !inteiroValido(emBranco)
  ) {
    return null;
  }
  return { nota, total, acertos, erros, emBranco };
}

function doErroDoFinalizar(erro: ErroDaApi): ResultadoDoFinalizar {
  const { status, codigo } = erro;
  if (status === 409) {
    return codigo === 'TENTATIVA_ENCERRADA'
      ? { tipo: 'jaEncerrada', motivo: motivoDoDetalhe(erro) }
      : { tipo: 'rejeitada', codigo };
  }
  if (status === 404) {
    return codigo === 'TENTATIVA_NAO_ENCONTRADA'
      ? { tipo: 'tentativaDesconhecida' }
      : { tipo: 'rejeitada', codigo };
  }
  if (status === 401) return { tipo: 'semSessao' };
  if (status === 403) return { tipo: 'semPermissao' };
  // O esquema do finalizar só documenta 503 (e não o 429): o 429 é tratado igual por segurança, como no PUT.
  if (status === 429)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'limite' };
  if (status === 503)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'ocupado' };
  if (status >= 500)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'servidor' };
  return { tipo: 'rejeitada', codigo };
}

/** `entrada` é a resposta do finalizar (200) ou o que ele lançou. Tudo que não é da API (rede, tempo esgotado) é rede. */
export function resultadoDoFinalizar(entrada: unknown): ResultadoDoFinalizar {
  if (entrada instanceof ErroDaApi) return doErroDoFinalizar(entrada);
  const status = statusDoCorpo(entrada);
  if (status === null) return { tipo: 'naoEncerrada' };
  if (status !== undefined) return { tipo: 'finalizada', status, nota: notaDoCorpo(entrada) };
  return { tipo: 'tentarDepois', segundos: null, motivo: 'rede' };
}
