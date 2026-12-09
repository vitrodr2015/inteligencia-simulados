// Gera os arquivos de cabeçalhos de web/seguranca/gerados/ (o `_headers` e o trecho do nginx) com a configuração PADRÃO (sem origens de
// imagem e com a API na mesma origem): um MODELO. O build grava os de verdade em dist/ com as variáveis do ambiente (D284).
// Rode na pasta web/: `npm run seguranca:gerar`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { gerarArquivoHeaders, gerarTrechoNginx } from '../seguranca/cabecalhos.ts';

const PADRAO = { imagens: [], api: null };
const DESTINO = new URL('../seguranca/gerados/', import.meta.url);
mkdirSync(DESTINO, { recursive: true });
writeFileSync(new URL('_headers', DESTINO), gerarArquivoHeaders(PADRAO));
writeFileSync(new URL('cabecalhos.nginx.conf', DESTINO), gerarTrechoNginx(PADRAO));
console.log('Cabeçalhos gerados em web/seguranca/gerados/.');
