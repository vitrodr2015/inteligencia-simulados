import type { components } from './schema';

type ErrorResponse = components['schemas']['ErrorResponse'];

/** Um campo recusado pela validação (400 VALIDACAO_FALHOU). A `mensagem` do servidor NÃO é mostrada: o texto vem de textos.ts. */
export type CampoInvalido = components['schemas']['CampoInvalido'];

/** O código estável do erro (ErrorResponse.codigo, tipado pelo contrato gerado). */
export type CodigoErro = ErrorResponse['codigo'];

/** Erro HTTP da API: a decisão do que mostrar usa o `codigo`, nunca o texto da mensagem. */
export class ErroDaApi extends Error {
  readonly status: number;
  readonly codigo: CodigoErro | null;

  /** Campos recusados (400). Vazio nos demais erros. */
  readonly campos: readonly CampoInvalido[];
  /** Segundos de espera do cabeçalho Retry-After (429 e 503); null se não veio ou não é um inteiro. */
  readonly esperarSegundos: number | null;
  /** O objeto `detalhes` do ErrorResponse (dados estruturados, como o tentativaId do 409). Só se lê por chave conhecida. */
  readonly detalhes: Readonly<Record<string, unknown>>;

  constructor(
    status: number,
    codigo: CodigoErro | null,
    extras: {
      campos?: readonly CampoInvalido[];
      esperarSegundos?: number | null;
      detalhes?: Readonly<Record<string, unknown>>;
    } = {},
  ) {
    super(`A API respondeu ${status}${codigo ? ` (${codigo})` : ''}`);
    this.name = 'ErroDaApi';
    this.status = status;
    this.codigo = codigo;
    this.campos = extras.campos ?? [];
    this.esperarSegundos = extras.esperarSegundos ?? null;
    this.detalhes = extras.detalhes ?? {};
  }
}

const FORMATO_DE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ehUuid = (valor: unknown): valor is string =>
  typeof valor === 'string' && FORMATO_DE_UUID.test(valor);

/** O id da tentativa em andamento que vem no 409 TENTATIVA_EM_ANDAMENTO (detalhes.tentativaId, D197); null se não veio um UUID. */
export function tentativaIdDoErro(erro: ErroDaApi): string | null {
  const id = erro.detalhes.tentativaId;
  return ehUuid(id) ? id : null;
}

function detalhesDoCorpo(corpo: unknown): Record<string, unknown> {
  if (typeof corpo !== 'object' || corpo === null || !('detalhes' in corpo)) return {};
  const { detalhes } = corpo as { detalhes: unknown };
  return typeof detalhes === 'object' && detalhes !== null && !Array.isArray(detalhes)
    ? { ...(detalhes as Record<string, unknown>) }
    : {};
}

/** Lê o `codigo` de um corpo de erro; qualquer corpo que não seja um ErrorResponse vira null. */
export function codigoDoCorpo(corpo: unknown): CodigoErro | null {
  if (typeof corpo === 'object' && corpo !== null && 'codigo' in corpo) {
    const { codigo } = corpo as { codigo: unknown };
    if (typeof codigo === 'string') return codigo as CodigoErro;
  }
  return null;
}

function camposDoCorpo(corpo: unknown): CampoInvalido[] {
  if (typeof corpo !== 'object' || corpo === null || !('campos' in corpo)) return [];
  const { campos } = corpo as { campos: unknown };
  if (!Array.isArray(campos)) return [];
  return campos.filter(
    (c): c is CampoInvalido =>
      typeof c === 'object' && c !== null && typeof (c as { campo?: unknown }).campo === 'string',
  );
}

/** Retry-After em segundos inteiros (o contrato usa segundos); qualquer outra forma vira null. */
export function esperaDoCabecalho(resposta: Response): number | null {
  const valor = resposta.headers.get('Retry-After');
  return valor !== null && /^[0-9]+$/.test(valor.trim()) ? Number(valor.trim()) : null;
}

/** Monta o ErroDaApi de uma resposta de erro: código, campos e espera. Nunca guarda o corpo nem a mensagem do servidor. */
export function erroDaResposta(corpo: unknown, resposta: Response): ErroDaApi {
  return new ErroDaApi(resposta.status, codigoDoCorpo(corpo), {
    campos: camposDoCorpo(corpo),
    esperarSegundos: esperaDoCabecalho(resposta),
    detalhes: detalhesDoCorpo(corpo),
  });
}
