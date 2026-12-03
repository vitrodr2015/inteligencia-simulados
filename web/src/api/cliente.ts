import createClient from 'openapi-fetch';
import { codigoDoCorpo, ErroDaApi } from './erro';
import type { paths } from './schema';

/** A URL base da API vem de VITE_API_BASE_URL (valor PÚBLICO). Vazio = a mesma origem do app. */
export function baseUrlConfigurada(): string {
  return import.meta.env.VITE_API_BASE_URL ?? '';
}

/** Cliente tipado pelo contrato gerado (web/src/api/schema.d.ts). Os caminhos já levam o /api/v1. */
export function criarCliente(baseUrl: string = baseUrlConfigurada()) {
  return createClient<paths>({
    baseUrl: baseUrl === '' ? window.location.origin : baseUrl,
    // Resolve o fetch a cada chamada (e não na criação), para os testes interceptarem com o msw.
    fetch: (pedido) => globalThis.fetch(pedido),
  });
}

export const cliente = criarCliente();

/** GET /termos/vigente (rota pública). Erro HTTP vira ErroDaApi; falha de rede propaga o erro do fetch. */
export async function buscarTermosVigentes(api: ReturnType<typeof criarCliente> = cliente) {
  const { data, error, response } = await api.GET('/api/v1/termos/vigente');
  if (data !== undefined) return data;
  throw new ErroDaApi(response.status, codigoDoCorpo(error));
}
