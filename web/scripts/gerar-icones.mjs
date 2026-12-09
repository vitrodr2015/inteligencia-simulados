// Gera os ícones PROVISÓRIOS de web/public/ (D283) em Node puro, sem dependência. Rode na pasta web/: `npm run icones:gerar`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { FAVICON_SVG, gerarIcones } from '../pwa/icones.ts';

const DESTINO = new URL('../public/', import.meta.url);
mkdirSync(DESTINO, { recursive: true });
for (const [nome, bytes] of gerarIcones()) writeFileSync(new URL(nome, DESTINO), bytes);
writeFileSync(new URL('favicon.svg', DESTINO), FAVICON_SVG);
console.log(
  'Ícones provisórios gerados em web/public/ (a arte definitiva é do responsável pelo produto).',
);
