import type { components } from './schema';

type ErrorResponse = components['schemas']['ErrorResponse'];

/** O código estável do erro (ErrorResponse.codigo, tipado pelo contrato gerado). */
export type CodigoErro = ErrorResponse['codigo'];

/** Erro HTTP da API: a decisão do que mostrar usa o `codigo`, nunca o texto da mensagem. */
export class ErroDaApi extends Error {
  readonly status: number;
  readonly codigo: CodigoErro | null;

  constructor(status: number, codigo: CodigoErro | null) {
    super(`A API respondeu ${status}${codigo ? ` (${codigo})` : ''}`);
    this.name = 'ErroDaApi';
    this.status = status;
    this.codigo = codigo;
  }
}

/** Lê o `codigo` de um corpo de erro; qualquer corpo que não seja um ErrorResponse vira null. */
export function codigoDoCorpo(corpo: unknown): CodigoErro | null {
  if (typeof corpo === 'object' && corpo !== null && 'codigo' in corpo) {
    const { codigo } = corpo as { codigo: unknown };
    if (typeof codigo === 'string') return codigo as CodigoErro;
  }
  return null;
}
