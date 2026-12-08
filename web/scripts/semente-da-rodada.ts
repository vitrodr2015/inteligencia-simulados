import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { semear, type Semente } from '../e2e/seed';

// UMA semente por banco (D249), mesmo quando a verificação real tem MAIS DE UM arquivo: o primeiro a precisar semeia e grava os ids
// (todos fictícios) no arquivo de `ARQUIVO_DA_SEMENTE`; os outros leem. Sem a variável, cada arquivo semeia por conta própria.
export async function obterSementeCompartilhada(base: string): Promise<Semente> {
  const arquivo = process.env.ARQUIVO_DA_SEMENTE;
  if (arquivo && existsSync(arquivo)) return JSON.parse(readFileSync(arquivo, 'utf8')) as Semente;
  const semente = await semear(base);
  if (arquivo) writeFileSync(arquivo, JSON.stringify(semente));
  return semente;
}
