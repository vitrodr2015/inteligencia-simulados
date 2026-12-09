import { montarAmbienteDaApi, montarAmbienteDoFront } from './ambiente.ts';
import { ErroDeUso, type Opcoes } from './opcoes.ts';
import { mascarar, segredosQueNaoSaem, type Segredos } from './segredos.ts';

// A lógica do `npm run ver-o-app` e do `ver-o-app:parar` (D289), SEM tocar Docker, processos nem rede de verdade: tudo entra por
// `Dependencias` (os testes usam objetos falsos; `real.ts` tem as de verdade). Regras: segredos só na memória e por variável de ambiente;
// a única saída com credenciais é a do aluno de teste (fictício); se algo falha no meio, o que subiu é desligado.

/** O que o arquivo de estado guarda: só ids de processo, nome do contêiner e portas. NUNCA segredos. */
export interface Estado {
  readonly versao: 1;
  readonly container: string;
  readonly portaDoBanco: number;
  readonly portaApi: number;
  readonly portaApp: number;
  pidApi: number | null;
  pidPreview: number | null;
}

export interface Dependencias {
  segredos(): Segredos;
  docker: {
    disponivel(): Promise<boolean>;
    subirMysql(nome: string, porta: number, senhaDoBanco: string): Promise<void>;
    esperarMysql(nome: string, senhaDoBanco: string): Promise<void>;
    existe(nome: string): Promise<boolean>;
    remover(nome: string): Promise<void>;
  };
  java: { disponivel(): Promise<boolean> };
  jar: { situacao(): Promise<'ok' | 'ausente' | 'velho'>; caminho(): string };
  processos: {
    iniciar(
      nome: 'api' | 'app',
      comando: string,
      argumentos: readonly string[],
      ambiente: Readonly<Record<string, string>>,
    ): Promise<number>;
    vivo(pid: number): boolean;
    parar(pid: number): Promise<void>;
    /**
     * O processo que ESCUTA nesta porta, se a linha de comando dele tiver uma das `marcas` (o jar da API, o vite): nunca o de outro programa.
     * No Windows o `java.exe` iniciado é um lançador que sai e deixa a JVM de verdade (outro PID) escutando; por isso o `parar` também
     * procura pelo dono da porta, e não só pelo PID guardado.
     */
    donoDaPorta(porta: number, marcas: readonly string[]): Promise<number | null>;
  };
  rede: {
    portaLivre(porta: number): Promise<boolean>;
    escolherPortaLivre(): Promise<number>;
    esperarHttp(endereco: string): Promise<void>;
  };
  front: {
    construir(ambiente: Readonly<Record<string, string>>): Promise<void>;
    comandoDoPreview(porta: number): { comando: string; argumentos: readonly string[] };
  };
  api: {
    semear(base: string, admin: { email: string; senha: string }): Promise<{ provaId: string }>;
    criarAluno(base: string, email: string, senha: string): Promise<void>;
    criarTentativas(
      base: string,
      email: string,
      senha: string,
      provaId: string,
      quantas: number,
    ): Promise<void>;
  };
  estado: { ler(): Estado | null; gravar(estado: Estado): void; apagar(): void };
  saida: {
    /** Andamento, em uma linha, sem segredos. */
    progresso(texto: string): void;
    aviso(texto: string): void;
    /** O bloco final (a URL e o aluno de teste). */
    resultado(linhas: readonly string[]): void;
  };
}

export const COMANDO_PARA_PARAR = 'npm run ver-o-app:parar';

/** Desliga o que o estado lista e confere que não sobrou nada. Devolve o que SOBROU (vazio = limpo). Nunca lança. */
async function desligar(d: Dependencias, estado: Estado): Promise<string[]> {
  const restos: string[] = [];
  for (const [nome, pid] of [
    ['o app (preview)', estado.pidPreview],
    ['a API', estado.pidApi],
  ] as const) {
    if (pid === null) continue;
    try {
      if (d.processos.vivo(pid)) await d.processos.parar(pid);
    } catch {
      // a conferência abaixo diz se ficou
    }
    if (d.processos.vivo(pid)) restos.push(`${nome} (processo ${pid}) ainda está rodando`);
  }
  // Se a porta ainda responde, o processo que a segura (a JVM real, que não é o PID guardado) é desligado se for NOSSO (jar ou vite).
  for (const [porta, marcas] of [
    [estado.portaApp, ['vite']],
    [estado.portaApi, [d.jar.caminho().split(/[/\\]/).pop() ?? 'etec']],
  ] as const) {
    try {
      if (await d.rede.portaLivre(porta)) continue;
      const dono = await d.processos.donoDaPorta(porta, marcas);
      if (dono !== null) await d.processos.parar(dono);
    } catch {
      // a conferência das portas, abaixo, diz se ficou
    }
  }
  try {
    if (await d.docker.existe(estado.container)) await d.docker.remover(estado.container);
  } catch {
    // a conferência abaixo diz se ficou
  }
  try {
    if (await d.docker.existe(estado.container))
      restos.push(`o contêiner ${estado.container} ainda existe`);
  } catch {
    restos.push(`não consegui conferir o contêiner ${estado.container}`);
  }
  for (const [nome, porta] of [
    ['do app', estado.portaApp],
    ['da API', estado.portaApi],
  ] as const) {
    if (!(await d.rede.portaLivre(porta)))
      restos.push(`a porta ${porta} (${nome}) ainda está ocupada`);
  }
  return restos;
}

/** `npm run ver-o-app:parar`: idempotente (sem ambiente, não faz nada). Devolve o que sobrou. */
export async function parar(d: Dependencias): Promise<string[]> {
  const estado = d.estado.ler();
  if (estado === null) {
    d.saida.progresso('Não há ambiente de teste rodando. Nada a parar.');
    return [];
  }
  const restos = await desligar(d, estado);
  if (restos.length === 0) {
    d.estado.apagar();
    d.saida.progresso('Tudo parado: API, app e banco desligados, contêiner e volume removidos.');
  } else {
    d.saida.aviso(`Ainda sobrou: ${restos.join('; ')}. Rode ${COMANDO_PARA_PARAR} de novo.`);
  }
  return restos;
}

/** `npm run ver-o-app`: sobe tudo, cria o aluno de teste e imprime só a URL, o e-mail e a senha dele e o comando para parar. */
export async function subir(d: Dependencias, opcoes: Opcoes): Promise<void> {
  if (d.estado.ler() !== null) {
    throw new ErroDeUso(
      `Já existe um ambiente de teste. Rode ${COMANDO_PARA_PARAR} antes de subir de novo.`,
    );
  }
  if (!(await d.docker.disponivel())) {
    throw new ErroDeUso(
      'O Docker não está respondendo. Ligue o Docker Desktop, espere ele ficar pronto e tente de novo.',
    );
  }
  if (!(await d.java.disponivel())) {
    throw new ErroDeUso(
      'Não encontrei o Java no PATH (a API precisa do Java 25). Instale e tente de novo.',
    );
  }
  const jar = await d.jar.situacao();
  if (jar === 'ausente') {
    throw new ErroDeUso(
      'O jar da API não existe. Gere com `./mvnw -DskipTests package` (no PowerShell: `mvnw.cmd -DskipTests package`) dentro da pasta etec/ e tente de novo.',
    );
  }
  if (jar === 'velho') {
    d.saida.aviso(
      'O jar da API é mais velho que o código de etec/. Se algo parecer estranho, gere de novo: `./mvnw -DskipTests package` dentro de etec/.',
    );
  }
  for (const [nome, porta, opcao] of [
    ['da API', opcoes.portaApi, '--porta-api'],
    ['do app', opcoes.portaApp, '--porta-app'],
  ] as const) {
    if (!(await d.rede.portaLivre(porta))) {
      throw new ErroDeUso(
        `A porta ${porta} (${nome}) já está em uso. Feche o que a usa ou escolha outra com ${opcao}=NÚMERO.`,
      );
    }
  }

  const segredos = d.segredos();
  const naoSaem = segredosQueNaoSaem(segredos);
  const portaDoBanco = await d.rede.escolherPortaLivre();
  const estado: Estado = {
    versao: 1,
    container: `ver-o-app-mysql-${portaDoBanco}`,
    portaDoBanco,
    portaApi: opcoes.portaApi,
    portaApp: opcoes.portaApp,
    pidApi: null,
    pidPreview: null,
  };
  d.estado.gravar(estado); // cedo: se o script morrer no meio, o `parar` ainda limpa

  const baseDaApi = `http://localhost:${opcoes.portaApi}`;
  const urlDoApp = `http://localhost:${opcoes.portaApp}/`;
  try {
    d.saida.progresso('1/5 Subindo o banco (MySQL descartável)...');
    await d.docker.subirMysql(estado.container, portaDoBanco, segredos.senhaDoBanco);
    await d.docker.esperarMysql(estado.container, segredos.senhaDoBanco);

    d.saida.progresso('2/5 Subindo a API...');
    estado.pidApi = await d.processos.iniciar(
      'api',
      'java',
      ['-jar', d.jar.caminho()],
      montarAmbienteDaApi({
        portaDoBanco,
        portaApi: opcoes.portaApi,
        portaApp: opcoes.portaApp,
        segredos,
      }),
    );
    d.estado.gravar(estado);
    await d.rede.esperarHttp(`${baseDaApi}/api/v1/termos/vigente`);

    d.saida.progresso('3/5 Criando as provas fictícias e o aluno de teste...');
    const semente = await d.api.semear(baseDaApi, {
      email: segredos.adminEmail,
      senha: segredos.adminSenha,
    });
    await d.api.criarAluno(baseDaApi, segredos.alunoEmail, segredos.alunoSenha);
    if (opcoes.tentativas > 0) {
      await d.api.criarTentativas(
        baseDaApi,
        segredos.alunoEmail,
        segredos.alunoSenha,
        semente.provaId,
        opcoes.tentativas,
      );
    }

    d.saida.progresso('4/5 Construindo o app...');
    const ambienteDoFront = montarAmbienteDoFront(opcoes.portaApi);
    await d.front.construir(ambienteDoFront);

    d.saida.progresso('5/5 Subindo o app...');
    const preview = d.front.comandoDoPreview(opcoes.portaApp);
    estado.pidPreview = await d.processos.iniciar(
      'app',
      preview.comando,
      preview.argumentos,
      ambienteDoFront,
    );
    d.estado.gravar(estado);
    await d.rede.esperarHttp(urlDoApp);

    d.saida.resultado([
      'O app de teste está no ar.',
      `Abra no navegador: ${urlDoApp}`,
      `E-mail do aluno de teste: ${segredos.alunoEmail}`,
      `Senha do aluno de teste: ${segredos.alunoSenha}`,
      `Para parar tudo: ${COMANDO_PARA_PARAR}`,
    ]);
  } catch (erro) {
    const restos = await desligar(d, estado);
    if (restos.length === 0) d.estado.apagar();
    const motivo = mascarar(erro instanceof Error ? erro.message : String(erro), naoSaem);
    throw new Error(
      restos.length === 0
        ? `A subida falhou: ${motivo}. O que tinha subido foi desligado.`
        : `A subida falhou: ${motivo}. Ainda sobrou: ${restos.join('; ')}. Rode ${COMANDO_PARA_PARAR}.`,
    );
  }
}
