// Confere web/dist/ depois do build (D285). Roda dentro do `npm run verificar`. As origens vêm das MESMAS variáveis do build.
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { conferirDist } from '../pwa/conferirDist.ts';
import { lerConfiguracaoDeSeguranca } from '../seguranca/origens.ts';

const env = loadEnv('production', process.cwd(), 'VITE_');
const problemas = conferirDist(
  fileURLToPath(new URL('../dist', import.meta.url)),
  lerConfiguracaoDeSeguranca(env),
);
if (problemas.length > 0) {
  console.error('ERRO: o dist/ não passou na conferência:');
  for (const problema of problemas) console.error(` - ${problema}`);
  process.exit(1);
}
console.log(
  'dist:conferir ok: sem script/estilo inline, manifesto e ícones certos, cabeçalhos em dia, nada proibido e tamanho dentro do limite.',
);
