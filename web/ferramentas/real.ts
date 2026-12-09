import { execFile, spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { semear } from '../e2e/seed.ts';
import type { Dependencias, Estado } from './orquestrador.ts';
import type { Segredos } from './segredos.ts';

// As dependências DE VERDADE do `ver-o-app` (Docker, processos, rede, arquivos), exercitadas pela subida real (a verificação da 8a) e não
// pelos testes de unidade. Os segredos só passam por VARIÁVEL DE AMBIENTE dos processos filhos: nunca por argumento de linha de comando
// (que aparece na lista de processos) e nunca por arquivo.

const executar = promisify(execFile);
const pastaDoWeb = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raizDoRepositorio = resolve(pastaDoWeb, '..');
const pastaDeEstado = join(pastaDoWeb, '.ver-o-app');
const arquivoDeEstado = join(pastaDeEstado, 'estado.json');
const pastaDoBuild = join(pastaDeEstado, 'dist');
const jar = join(raizDoRepositorio, 'etec', 'target', 'etec-0.0.1-SNAPSHOT.jar');
const vite = join(pastaDoWeb, 'node_modules', 'vite', 'bin', 'vite.js');

const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

/** Alguém responde nesta porta? (A tentativa de ouvir sozinha engana no Windows quando o outro ouve só em 127.0.0.1.) */
function algumaCoisaResponde(porta: number): Promise<boolean> {
  return new Promise((resolver) => {
    const socket = net.connect({ port: porta, host: '127.0.0.1' });
    const fim = (ocupada: boolean) => {
      socket.destroy();
      resolver(ocupada);
    };
    socket.setTimeout(700, () => fim(false));
    socket.once('connect', () => fim(true));
    socket.once('error', () => fim(false));
  });
}

async function conseguiOuvir(porta: number): Promise<boolean> {
  return new Promise((resolver) => {
    const servidor = net.createServer();
    servidor.once('error', () => resolver(false));
    servidor.listen(porta, '127.0.0.1', () => servidor.close(() => resolver(true)));
  });
}

function lerEstado(): Estado | null {
  if (!existsSync(arquivoDeEstado)) return null;
  try {
    const bruto = JSON.parse(readFileSync(arquivoDeEstado, 'utf8')) as Partial<Estado>;
    if (bruto.versao !== 1 || typeof bruto.container !== 'string') return null;
    return bruto as Estado;
  } catch {
    return null;
  }
}

async function pedir(
  base: string,
  caminho: string,
  opcoes: { metodo?: string; corpo?: unknown; token?: string } = {},
): Promise<{ status: number; corpo: unknown }> {
  for (let tentativa = 0; ; tentativa++) {
    const resposta = await fetch(`${base}${caminho}`, {
      method: opcoes.metodo ?? 'GET',
      headers: {
        ...(opcoes.corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(opcoes.token === undefined ? {} : { Authorization: `Bearer ${opcoes.token}` }),
      },
      ...(opcoes.corpo === undefined ? {} : { body: JSON.stringify(opcoes.corpo) }),
    });
    if ((resposta.status === 429 || resposta.status === 503) && tentativa < 3) {
      await dormir(Math.min(Number(resposta.headers.get('Retry-After') ?? '2'), 10) * 1000);
      continue;
    }
    const texto = await resposta.text();
    return { status: resposta.status, corpo: texto === '' ? null : (JSON.parse(texto) as unknown) };
  }
}

export function criarDependenciasReais(segredos: Segredos): Dependencias {
  return {
    segredos: () => segredos,
    docker: {
      async disponivel() {
        try {
          await executar('docker', ['info'], { timeout: 20_000 });
          return true;
        } catch {
          return false;
        }
      },
      async subirMysql(nome, porta, senhaDoBanco) {
        // A senha vai pelo AMBIENTE do cliente docker (`-e NOME` sem valor), nunca na linha de comando.
        await executar(
          'docker',
          [
            'run',
            '-d',
            '--name',
            nome,
            '--label',
            'ver-o-app=1',
            '-p',
            `127.0.0.1:${porta}:3306`,
            '-e',
            'MYSQL_DATABASE=etec',
            '-e',
            'MYSQL_ROOT_PASSWORD',
            'mysql:8.4',
            '--character-set-server=utf8mb4',
            '--collation-server=utf8mb4_unicode_ci',
          ],
          { env: { ...process.env, MYSQL_ROOT_PASSWORD: senhaDoBanco }, timeout: 300_000 },
        );
      },
      async esperarMysql(nome, senhaDoBanco) {
        const ping = async () => {
          try {
            await executar(
              'docker',
              [
                'exec',
                '-e',
                'MYSQL_PWD',
                nome,
                'mysqladmin',
                'ping',
                '-h',
                '127.0.0.1',
                '--silent',
              ],
              {
                env: { ...process.env, MYSQL_PWD: senhaDoBanco },
                timeout: 15_000,
              },
            );
            return true;
          } catch {
            return false;
          }
        };
        for (let n = 0; n < 60; n++) {
          if (await ping()) {
            await dormir(5000); // o mysqld reinicia uma vez depois de inicializar; confirma de novo
            if (await ping()) return;
          }
          await dormir(2000);
        }
        throw new Error('O MySQL não ficou pronto a tempo.');
      },
      async existe(nome) {
        const { stdout } = await executar('docker', [
          'ps',
          '-a',
          '--filter',
          `name=^${nome}$`,
          '--format',
          '{{.Names}}',
        ]);
        return stdout.trim() !== '';
      },
      async remover(nome) {
        await executar('docker', ['rm', '-fv', nome], { timeout: 60_000 });
      },
    },
    java: {
      async disponivel() {
        try {
          await executar('java', ['-version'], { timeout: 20_000 });
          return true;
        } catch {
          return false;
        }
      },
    },
    jar: {
      async situacao() {
        if (!existsSync(jar)) return 'ausente';
        try {
          const { stdout } = await executar(
            'git',
            ['log', '-1', '--format=%ct', '--', 'etec/src', 'etec/pom.xml'],
            { cwd: raizDoRepositorio },
          );
          const commit = Number(stdout.trim()) * 1000;
          // O jar do Spring Boot sai com a data de modificação de 1980 (build reprodutível): vale a data em que o ARQUIVO foi criado/alterado
          // no disco (o maior entre criação, modificação e mudança), não a data gravada dentro dele.
          const arquivo = statSync(jar);
          const gerado = Math.max(arquivo.mtimeMs, arquivo.birthtimeMs, arquivo.ctimeMs);
          return Number.isFinite(commit) && commit > gerado ? 'velho' : 'ok';
        } catch {
          return 'ok';
        }
      },
      caminho: () => jar,
    },
    processos: {
      async iniciar(nome, comando, argumentos, ambiente) {
        mkdirSync(pastaDeEstado, { recursive: true });
        // A API roda numa pasta VAZIA e sem perfil: nada de application-local.yml (que é do usuário e nunca é lido).
        const pasta = nome === 'api' ? join(pastaDeEstado, 'api-cwd') : pastaDoWeb;
        mkdirSync(pasta, { recursive: true });
        // O log vai por DESCRITOR DE ARQUIVO no spawn. No Windows (testado nesta máquina) o modo muda por processo: o java.exe NÃO pode ser
        // "destacado" (detached), senão não escreve nem no descritor nem num redirecionamento do shell e o log fica vazio; já o preview do
        // Vite PRECISA ser destacado, senão morre quando o script termina. Fora do Windows, `detached` cria o grupo de processos que o "parar"
        // encerra de uma vez. `windowsHide` separa os dois do console (fechar o terminal não os derruba) e `unref` deixa o script terminar.
        const destacado = process.platform !== 'win32' || nome === 'app';
        const log = openSync(join(pastaDeEstado, `${nome}.log`), 'a');
        const filho = spawn(comando, [...argumentos], {
          cwd: pasta,
          env: { ...process.env, ...ambiente },
          detached: destacado,
          stdio: ['ignore', log, log],
          windowsHide: true,
        });
        filho.unref();
        closeSync(log);
        if (filho.pid === undefined) throw new Error(`Não consegui iniciar ${nome}.`);
        return filho.pid;
      },
      vivo(pid) {
        try {
          process.kill(pid, 0);
          return true;
        } catch {
          return false;
        }
      },
      async donoDaPorta(porta, marcas) {
        try {
          if (process.platform === 'win32') {
            const comando = `$c = Get-NetTCPConnection -LocalPort ${porta} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"; "$($c.OwningProcess)|$($p.CommandLine)" }`;
            const { stdout } = await executar('powershell', ['-NoProfile', '-Command', comando], {
              timeout: 20_000,
            });
            const [pid, ...linha] = stdout.trim().split('|');
            const alvo = Number(pid);
            return Number.isInteger(alvo) && marcas.some((marca) => linha.join('|').includes(marca))
              ? alvo
              : null;
          }
          const { stdout } = await executar('lsof', ['-ti', `tcp:${porta}`, '-sTCP:LISTEN']);
          const alvo = Number(stdout.trim().split(/\r?\n/)[0]);
          if (!Number.isInteger(alvo)) return null;
          const { stdout: linha } = await executar('ps', ['-p', String(alvo), '-o', 'args=']);
          return marcas.some((marca) => linha.includes(marca)) ? alvo : null;
        } catch {
          return null;
        }
      },
      async parar(pid) {
        if (process.platform === 'win32') {
          await executar('taskkill', ['/PID', String(pid), '/T', '/F']).catch(() => undefined);
        } else {
          try {
            process.kill(-pid);
          } catch {
            process.kill(pid);
          }
        }
        for (let n = 0; n < 20; n++) {
          try {
            process.kill(pid, 0);
          } catch {
            return;
          }
          await dormir(250);
        }
      },
    },
    rede: {
      async portaLivre(porta) {
        return !(await algumaCoisaResponde(porta)) && (await conseguiOuvir(porta));
      },
      escolherPortaLivre() {
        return new Promise((resolver, rejeitar) => {
          const servidor = net.createServer();
          servidor.once('error', rejeitar);
          servidor.listen(0, '127.0.0.1', () => {
            const endereco = servidor.address();
            const porta = typeof endereco === 'object' && endereco !== null ? endereco.port : 0;
            servidor.close(() => resolver(porta));
          });
        });
      },
      async esperarHttp(endereco) {
        for (let n = 0; n < 90; n++) {
          try {
            const resposta = await fetch(endereco);
            if (resposta.status < 500) return;
          } catch {
            // ainda subindo
          }
          await dormir(2000);
        }
        throw new Error(`${endereco} não respondeu a tempo.`);
      },
    },
    front: {
      async construir(ambiente) {
        await executar(
          process.execPath,
          [vite, 'build', '--outDir', pastaDoBuild, '--emptyOutDir', '--logLevel', 'warn'],
          {
            cwd: pastaDoWeb,
            env: { ...process.env, ...ambiente, NODE_ENV: 'production' },
            timeout: 180_000,
          },
        );
      },
      comandoDoPreview: (porta) => ({
        comando: process.execPath,
        argumentos: [
          vite,
          'preview',
          '--outDir',
          pastaDoBuild,
          '--port',
          String(porta),
          '--strictPort',
          '--host',
          'localhost',
        ],
      }),
    },
    api: {
      async semear(base, admin) {
        const semente = await semear(base, admin);
        return { provaId: semente.provaId };
      },
      async criarAluno(base, email, senha) {
        const termos = await pedir(base, '/api/v1/termos/vigente');
        const versao = (termos.corpo as { versao?: string } | null)?.versao;
        const cadastro = await pedir(base, '/api/v1/auth/register', {
          metodo: 'POST',
          corpo: {
            nome: 'Aluno Ficticio de Teste',
            email,
            dataNascimento: '2008-05-10',
            senha,
            aceiteTermosVersao: versao,
          },
        });
        if (cadastro.status >= 300)
          throw new Error(`O cadastro do aluno de teste foi recusado (${cadastro.status}).`);
      },
      async criarTentativas(base, email, senha, provaId, quantas) {
        const entrada = await pedir(base, '/api/v1/auth/signin', {
          metodo: 'POST',
          corpo: { email, senha },
        });
        const token = (entrada.corpo as { accessToken?: string } | null)?.accessToken;
        if (entrada.status >= 300 || token === undefined)
          throw new Error(`O login do aluno de teste foi recusado (${entrada.status}).`);
        for (let n = 1; n <= quantas; n++) {
          const nova = await pedir(base, '/api/v1/tentativas', {
            metodo: 'POST',
            corpo: { provaId },
            token,
          });
          const id = (nova.corpo as { id?: string } | null)?.id;
          if (nova.status >= 300 || id === undefined)
            throw new Error(`Não consegui criar a tentativa ${n} (${nova.status}).`);
          const fim = await pedir(base, `/api/v1/tentativas/${id}/finalizar`, {
            metodo: 'POST',
            token,
          });
          if (fim.status >= 300)
            throw new Error(`Não consegui finalizar a tentativa ${n} (${fim.status}).`);
        }
      },
    },
    estado: {
      ler: lerEstado,
      gravar(estado) {
        mkdirSync(pastaDeEstado, { recursive: true });
        writeFileSync(arquivoDeEstado, JSON.stringify(estado, null, 2)); // só ids, nome do contêiner e portas: NUNCA segredos
      },
      apagar() {
        rmSync(pastaDeEstado, { recursive: true, force: true });
      },
    },
    saida: {
      progresso: (texto) => void process.stderr.write(`${texto}\n`),
      aviso: (texto) => void process.stderr.write(`AVISO: ${texto}\n`),
      resultado: (linhas) => void process.stdout.write(`\n${linhas.join('\n')}\n`),
    },
  };
}
