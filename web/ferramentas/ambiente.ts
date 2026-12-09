import type { Segredos } from './segredos.ts';

// O ambiente dos processos filhos, SÓ por variável (nenhum arquivo de configuração). O backend não muda: usa as variáveis que ele já tem.

export interface DadosDoAmbiente {
  readonly portaDoBanco: number;
  readonly portaApi: number;
  readonly portaApp: number;
  readonly segredos: Segredos;
}

/** As variáveis da API (jar do código atual). O CORS aceita SÓ a origem do `vite preview` (D100, D123). */
export function montarAmbienteDaApi(dados: DadosDoAmbiente): Record<string, string> {
  return {
    DB_URL: `jdbc:mysql://localhost:${dados.portaDoBanco}/etec`,
    DB_USER: 'root',
    DB_PASSWORD: dados.segredos.senhaDoBanco,
    JWT_SECRET: dados.segredos.segredoJwt,
    ADMIN_EMAIL: dados.segredos.adminEmail,
    ADMIN_SENHA: dados.segredos.adminSenha,
    TERMOS_VERSAO: 'v1-teste',
    TERMOS_URL: 'https://exemplo.invalid/termos',
    SERVER_PORT: String(dados.portaApi),
    CORS_ALLOWED_ORIGINS: `http://localhost:${dados.portaApp}`,
  };
}

/** O ambiente do build e do preview do front: SÓ a origem pública da API (nenhum segredo vai para o front). */
export function montarAmbienteDoFront(portaApi: number): Record<string, string> {
  return { VITE_API_BASE_URL: `http://localhost:${portaApi}` };
}
