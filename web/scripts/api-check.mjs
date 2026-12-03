// Falha se web/src/api/schema.d.ts não for exatamente o que o instantâneo gera (o cliente gerado está defasado).
import { existsSync, readFileSync } from 'node:fs';
import { DESTINO, gerar } from './gerar-schema.mjs';

const esperado = await gerar();
const atual = existsSync(DESTINO) ? readFileSync(DESTINO, 'utf8').replace(/\r\n/g, '\n') : null;
if (atual !== esperado) {
  console.error(
    'ERRO: web/src/api/schema.d.ts está DEFASADO em relação a etec/docs/openapi.json.\n' +
      'Como corrigir: na pasta web/, rode `npm run api:gen` e commite o arquivo gerado junto com a mudança da API (D225).\n' +
      'Nunca edite o schema.d.ts à mão.',
  );
  process.exit(1);
}
console.log('api:check ok: o cliente gerado está em dia com o instantâneo.');
