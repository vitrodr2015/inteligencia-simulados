// Gera o conteúdo de web/src/api/schema.d.ts a partir do instantâneo do contrato (etec/docs/openapi.json, D225).
import openapiTS, { astToString } from 'openapi-typescript';

export const ORIGEM = new URL('../../etec/docs/openapi.json', import.meta.url);
export const DESTINO = new URL('../src/api/schema.d.ts', import.meta.url);

const CABECALHO =
  '// GERADO: não edite à mão. Gerado por `npm run api:gen` a partir de etec/docs/openapi.json.\n' +
  '// Se a API mudou: atualize o instantâneo no backend (D225), rode `npm run api:gen` e commite este arquivo.\n\n';

export async function gerar() {
  const ast = await openapiTS(ORIGEM);
  return (CABECALHO + astToString(ast)).replace(/\r\n/g, '\n');
}
