import { writeFileSync } from 'node:fs';
import { DESTINO, gerar } from './gerar-schema.mjs';

writeFileSync(DESTINO, await gerar());
console.log('web/src/api/schema.d.ts gerado a partir de etec/docs/openapi.json.');
