// Os segredos do ambiente de teste (`npm run ver-o-app`, fatia 8a, D289). Gerados ALEATÓRIOS na hora, ficam só na memória do processo e
// só vão para os processos filhos por VARIÁVEL DE AMBIENTE: nunca em arquivo, nunca no log. A única saída que mostra credenciais é a do
// ALUNO de teste (fictício e descartável), de propósito.

/** `bytes` bytes aleatórios em hexadecimal (2 caracteres por byte). */
export function aleatorio(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

export interface Segredos {
  readonly senhaDoBanco: string;
  readonly segredoJwt: string;
  readonly adminEmail: string;
  readonly adminSenha: string;
  /** O aluno de teste: e-mail inventado (domínio .invalid) e senha descartável. É o ÚNICO par que o script imprime. */
  readonly alunoEmail: string;
  readonly alunoSenha: string;
}

export function gerarSegredos(gerar: (bytes: number) => string = aleatorio): Segredos {
  return {
    senhaDoBanco: gerar(16),
    segredoJwt: gerar(32),
    adminEmail: `admin.${gerar(4)}@exemplo.invalid`,
    // 12 a 72 bytes, sem espaço nas pontas, sem quebra de linha e sem marcador de exemplo (D125).
    adminSenha: `Aa1-${gerar(12)}`,
    alunoEmail: `aluno.${gerar(4)}@exemplo.invalid`,
    alunoSenha: `Aa1-${gerar(8)}`,
  };
}

/** Os valores que NUNCA podem aparecer na saída nem em arquivo (tudo, menos o par do aluno de teste). */
export function segredosQueNaoSaem(segredos: Segredos): string[] {
  return [segredos.senhaDoBanco, segredos.segredoJwt, segredos.adminEmail, segredos.adminSenha];
}

/** Troca por `***` qualquer segredo que apareça num texto (usada nas mensagens de erro, por segurança). */
export function mascarar(texto: string, segredos: readonly string[]): string {
  return segredos.reduce(
    (atual, segredo) => (segredo === '' ? atual : atual.split(segredo).join('***')),
    texto,
  );
}
