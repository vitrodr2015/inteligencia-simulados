import { describe, expect, it } from 'vitest';
import { ErroDeUso, lerOpcoes } from '../../ferramentas/opcoes';
import {
  COMANDO_PARA_PARAR,
  parar,
  subir,
  type Dependencias,
  type Estado,
} from '../../ferramentas/orquestrador';
import { gerarSegredos, segredosQueNaoSaem } from '../../ferramentas/segredos';

// A lógica do ver-o-app com Docker, processos e rede de MENTIRA (objetos falsos). Dados FICTÍCIOS.

interface Falhas {
  docker?: boolean;
  java?: boolean;
  jar?: 'ok' | 'ausente' | 'velho';
  portasOcupadas?: number[];
  semear?: boolean;
  mysql?: boolean;
  esperarApi?: boolean;
  construir?: boolean;
  /** O processo não morre quando pedimos (para testar o resto). */
  teimoso?: boolean;
  /** O contêiner não some (para testar o resto). */
  conteinerTeimoso?: boolean;
}

function criarMundo(falhas: Falhas = {}) {
  const segredos = gerarSegredos();
  const chamadas: string[] = [];
  const saida = { progresso: [] as string[], aviso: [] as string[], resultado: [] as string[][] };
  const ambientes: { nome: string; ambiente: Record<string, string> }[] = [];
  let estadoGravado: Estado | null = null;
  /** TODAS as gravações do estado, em ordem (o que iria para o arquivo): nenhuma pode ter segredo, nem de passagem. */
  const gravacoesDoEstado: string[] = [];
  const vivos = new Set<number>();
  let proximoPid = 1000;
  const conteineres = new Set<string>();
  const portasOcupadas = new Set(falhas.portasOcupadas ?? []);
  /** Quem segura cada porta DEPOIS de o PID guardado morrer (a JVM real do Windows): o `parar` a encontra pela porta. */
  const donosDasPortas = new Map<number, number>();
  let tentativasCriadas = -1;

  const d: Dependencias = {
    segredos: () => segredos,
    docker: {
      disponivel: async () => !falhas.docker,
      async subirMysql(nome) {
        chamadas.push('docker.subirMysql');
        if (falhas.mysql) throw new Error(`falha ao subir o mysql com ${segredos.senhaDoBanco}`);
        conteineres.add(nome);
      },
      async esperarMysql() {
        chamadas.push('docker.esperarMysql');
      },
      existe: async (nome) => conteineres.has(nome),
      async remover(nome) {
        chamadas.push('docker.remover');
        if (!falhas.conteinerTeimoso) conteineres.delete(nome);
      },
    },
    java: { disponivel: async () => !falhas.java },
    jar: { situacao: async () => falhas.jar ?? 'ok', caminho: () => 'etec.jar' },
    processos: {
      async iniciar(nome, _comando, _argumentos, ambiente) {
        chamadas.push(`processos.iniciar:${nome}`);
        ambientes.push({ nome, ambiente: { ...ambiente } });
        const pid = proximoPid++;
        vivos.add(pid);
        return pid;
      },
      vivo: (pid) => vivos.has(pid),
      async donoDaPorta(porta) {
        chamadas.push(`processos.donoDaPorta:${porta}`);
        return donosDasPortas.get(porta) ?? null;
      },
      async parar(pid) {
        chamadas.push(`processos.parar:${pid}`);
        if (!falhas.teimoso) vivos.delete(pid);
        for (const [porta, dono] of donosDasPortas)
          if (dono === pid && !falhas.teimoso) portasOcupadas.delete(porta);
      },
    },
    rede: {
      portaLivre: async (porta) => !portasOcupadas.has(porta),
      escolherPortaLivre: async () => 3555,
      async esperarHttp(endereco) {
        chamadas.push(`rede.esperarHttp:${endereco}`);
        if (falhas.esperarApi && endereco.includes('/api/'))
          throw new Error('a API não respondeu a tempo');
      },
    },
    front: {
      async construir(ambiente) {
        chamadas.push('front.construir');
        ambientes.push({ nome: 'build', ambiente: { ...ambiente } });
        if (falhas.construir) throw new Error('o build falhou');
      },
      comandoDoPreview: (porta) => ({
        comando: 'node',
        argumentos: ['vite', 'preview', String(porta)],
      }),
    },
    api: {
      async semear() {
        chamadas.push('api.semear');
        if (falhas.semear) throw new Error(`a semente falhou para ${segredos.adminSenha}`);
        return { provaId: 'prova-1' };
      },
      async criarAluno() {
        chamadas.push('api.criarAluno');
      },
      async criarTentativas(_base, _email, _senha, _prova, quantas) {
        chamadas.push('api.criarTentativas');
        tentativasCriadas = quantas;
      },
    },
    estado: {
      ler: () => estadoGravado,
      gravar(estado) {
        gravacoesDoEstado.push(JSON.stringify(estado));
        estadoGravado = { ...estado };
      },
      apagar() {
        chamadas.push('estado.apagar');
        estadoGravado = null;
      },
    },
    saida: {
      progresso: (t) => void saida.progresso.push(t),
      aviso: (t) => void saida.aviso.push(t),
      resultado: (l) => void saida.resultado.push([...l]),
    },
  };
  return {
    d,
    segredos,
    chamadas,
    saida,
    ambientes,
    vivos,
    conteineres,
    donosDasPortas,
    portasOcupadas,
    gravacoesDoEstado,
    estado: () => estadoGravado,
    tentativasCriadas: () => tentativasCriadas,
    tudoQueFoiDito: () =>
      [...saida.progresso, ...saida.aviso, ...saida.resultado.flat()].join('\n'),
  };
}

describe('subir', () => {
  it('deve subir na ordem certa (banco, API, semente, aluno, build, app) e imprimir so a URL, o aluno e o comando para parar', async () => {
    const m = criarMundo();

    await subir(m.d, lerOpcoes([]));

    expect(m.chamadas).toEqual([
      'docker.subirMysql',
      'docker.esperarMysql',
      'processos.iniciar:api',
      'rede.esperarHttp:http://localhost:8099/api/v1/termos/vigente',
      'api.semear',
      'api.criarAluno',
      'front.construir',
      'processos.iniciar:app',
      'rede.esperarHttp:http://localhost:4173/',
    ]);
    expect(m.saida.resultado).toEqual([
      [
        'O app de teste está no ar.',
        'Abra no navegador: http://localhost:4173/',
        `E-mail do aluno de teste: ${m.segredos.alunoEmail}`,
        `Senha do aluno de teste: ${m.segredos.alunoSenha}`,
        `Para parar tudo: ${COMANDO_PARA_PARAR}`,
      ],
    ]);
  });

  it('deve NUNCA imprimir o segredo do banco, o do JWT nem o e-mail e a senha do admin (nem no andamento, nem nos avisos, nem no resultado)', async () => {
    const m = criarMundo({ jar: 'velho' });

    await subir(m.d, lerOpcoes(['--tentativas=3']));

    for (const segredo of segredosQueNaoSaem(m.segredos))
      expect(m.tudoQueFoiDito()).not.toContain(segredo);
    expect(m.saida.aviso.length).toBe(1); // o jar velho vira aviso, sem segredo
  });

  it('deve os segredos irem SO por variavel de ambiente: a API recebe os da API e o front e o build recebem so a origem da API', async () => {
    const m = criarMundo();

    await subir(m.d, lerOpcoes([]));

    const api = m.ambientes.find((a) => a.nome === 'api')?.ambiente ?? {};
    expect(api.DB_PASSWORD).toBe(m.segredos.senhaDoBanco);
    expect(api.CORS_ALLOWED_ORIGINS).toBe('http://localhost:4173');
    for (const nome of ['build', 'app']) {
      const ambiente = m.ambientes.find((a) => a.nome === nome)?.ambiente ?? {};
      expect(ambiente, nome).toEqual({ VITE_API_BASE_URL: 'http://localhost:8099' });
    }
  });

  it('deve o arquivo de estado guardar so ids de processo, nome do conteiner e portas (nunca segredos)', async () => {
    const m = criarMundo();

    await subir(m.d, lerOpcoes([]));

    // O estado FINAL e CADA gravação (também as de passagem, que depois são sobrescritas): nenhuma leva segredo.
    const texto = [JSON.stringify(m.estado()), ...m.gravacoesDoEstado].join('\n');
    expect(m.gravacoesDoEstado.length).toBeGreaterThanOrEqual(3);
    for (const segredo of Object.values(m.segredos)) expect(texto).not.toContain(segredo);
    expect(m.estado()).toMatchObject({
      versao: 1,
      container: 'ver-o-app-mysql-3555',
      portaDoBanco: 3555,
      portaApi: 8099,
      portaApp: 4173,
      pidApi: 1000,
      pidPreview: 1001,
    });
  });

  it('deve criar as tentativas so quando --tentativas e maior que zero, na quantidade pedida', async () => {
    const com = criarMundo();
    const sem = criarMundo();

    await subir(com.d, lerOpcoes(['--tentativas=45']));
    await subir(sem.d, lerOpcoes(['--tentativas=0']));

    expect(com.tentativasCriadas()).toBe(45);
    expect(com.chamadas).toContain('api.criarTentativas');
    expect(sem.chamadas).not.toContain('api.criarTentativas');
  });

  it('deve usar as portas escolhidas na URL, no CORS e no endereco da API', async () => {
    const m = criarMundo();

    await subir(m.d, lerOpcoes(['--porta-api=9100', '--porta-app=9200']));

    expect(m.saida.resultado[0]?.[1]).toBe('Abra no navegador: http://localhost:9200/');
    expect(m.ambientes.find((a) => a.nome === 'api')?.ambiente.CORS_ALLOWED_ORIGINS).toBe(
      'http://localhost:9200',
    );
    expect(m.ambientes.find((a) => a.nome === 'build')?.ambiente.VITE_API_BASE_URL).toBe(
      'http://localhost:9100',
    );
  });
});

describe('antes de subir (nada sobe se o ambiente nao serve)', () => {
  it.each([
    ['o Docker parado', { docker: true }, /Docker não está respondendo/],
    ['sem o Java', { java: true }, /Java/],
    ['sem o jar', { jar: 'ausente' as const }, /jar da API não existe.*mvnw/s],
    ['a porta da API ocupada', { portasOcupadas: [8099] }, /porta 8099 \(da API\).*--porta-api/],
    ['a porta do app ocupada', { portasOcupadas: [4173] }, /porta 4173 \(do app\).*--porta-app/],
  ])('deve avisar com clareza e nao subir nada com %s', async (_nome, falhas, mensagem) => {
    const m = criarMundo(falhas);

    await expect(subir(m.d, lerOpcoes([]))).rejects.toThrow(ErroDeUso);
    await expect(subir(m.d, lerOpcoes([]))).rejects.toThrow(mensagem);

    expect(m.chamadas).toEqual([]);
    expect(m.estado()).toBeNull();
  });

  it('deve recusar subir de novo quando ja ha um ambiente (manda parar antes)', async () => {
    const m = criarMundo();
    await subir(m.d, lerOpcoes([]));

    await expect(subir(m.d, lerOpcoes([]))).rejects.toThrow(/npm run ver-o-app:parar/);
  });
});

describe('falha no meio da subida (limpa o que subiu)', () => {
  it.each([
    ['o banco', { mysql: true }],
    ['a API nao responder', { esperarApi: true }],
    ['a semente', { semear: true }],
    ['o build', { construir: true }],
  ])('deve desligar tudo e limpar o estado quando falha %s', async (_nome, falhas) => {
    const m = criarMundo(falhas);

    await expect(subir(m.d, lerOpcoes([]))).rejects.toThrow(/A subida falhou.*foi desligado/s);

    expect(m.vivos.size).toBe(0);
    expect(m.conteineres.size).toBe(0);
    expect(m.estado()).toBeNull();
    expect(m.saida.resultado).toEqual([]); // nenhuma URL nem credencial impressa
  });

  it('deve mascarar o segredo que aparecer na mensagem do erro', async () => {
    const m = criarMundo({ semear: true });

    const erro = await subir(m.d, lerOpcoes([])).catch((e: Error) => e);

    expect(erro).toBeInstanceOf(Error);
    expect((erro as Error).message).toContain('***');
    for (const segredo of segredosQueNaoSaem(m.segredos))
      expect((erro as Error).message).not.toContain(segredo);
  });

  it('deve guardar o estado e mandar rodar o parar quando a limpeza do proprio erro nao consegue desligar tudo', async () => {
    const m = criarMundo({ semear: true, teimoso: true });

    await expect(subir(m.d, lerOpcoes([]))).rejects.toThrow(
      /Ainda sobrou.*npm run ver-o-app:parar/s,
    );

    expect(m.estado()).not.toBeNull(); // o `parar` ainda sabe o que limpar
  });
});

describe('parar', () => {
  it('deve desligar a API e o app, remover o conteiner, conferir e apagar o estado', async () => {
    const m = criarMundo();
    await subir(m.d, lerOpcoes([]));

    const restos = await parar(m.d);

    expect(restos).toEqual([]);
    expect(m.vivos.size).toBe(0);
    expect(m.conteineres.size).toBe(0);
    expect(m.estado()).toBeNull();
    expect(m.saida.progresso.at(-1)).toMatch(/Tudo parado.*contêiner e volume removidos/);
  });

  it('deve ser IDEMPOTENTE: sem ambiente nao faz nada e a segunda chamada tambem nao', async () => {
    const m = criarMundo();
    await subir(m.d, lerOpcoes([]));
    await parar(m.d);
    const chamadasDepois = m.chamadas.length;

    const segunda = await parar(m.d);
    const semNada = await parar(criarMundo().d);

    expect(segunda).toEqual([]);
    expect(semNada).toEqual([]);
    expect(m.chamadas.length).toBe(chamadasDepois); // nada novo foi tocado
  });

  it('deve dizer o que SOBROU (processo e conteiner que nao morrem) e manter o estado para tentar de novo', async () => {
    const m = criarMundo({ teimoso: true, conteinerTeimoso: true });
    await subir(m.d, lerOpcoes([]));

    const restos = await parar(m.d);

    expect(restos.join('\n')).toMatch(/app \(preview\).*ainda está rodando/);
    expect(restos.join('\n')).toMatch(/API.*ainda está rodando/);
    expect(restos.join('\n')).toMatch(/contêiner ver-o-app-mysql-3555 ainda existe/);
    expect(m.estado()).not.toBeNull();
    expect(m.saida.aviso.at(-1)).toMatch(/Ainda sobrou/);
  });

  it('deve apontar a porta que continua ocupada depois de parar', async () => {
    const m = criarMundo({ portasOcupadas: [] });
    await subir(m.d, lerOpcoes([]));
    // depois de subir, alguém "segura" a porta do app
    const original = m.d.rede.portaLivre;
    m.d.rede.portaLivre = async (porta) => (porta === 4173 ? false : original(porta));

    const restos = await parar(m.d);

    expect(restos.join('\n')).toMatch(/porta 4173 \(do app\) ainda está ocupada/);
  });

  it('deve achar pelo DONO DA PORTA a JVM real que sobrou quando o PID guardado (o lancador do Windows) ja morreu, e desliga-la', async () => {
    const m = criarMundo();
    await subir(m.d, lerOpcoes([]));
    m.vivos.delete(1000); // o lançador java.exe saiu
    m.vivos.add(5555); // a JVM de verdade escuta na porta da API
    m.portasOcupadas.add(8099);
    m.donosDasPortas.set(8099, 5555);

    const restos = await parar(m.d);

    expect(restos).toEqual([]);
    expect(m.chamadas).toContain('processos.donoDaPorta:8099');
    expect(m.chamadas).toContain('processos.parar:5555');
    expect(m.vivos.has(5555)).toBe(false);
    expect(m.estado()).toBeNull();
  });

  it('deve NAO matar nada quando a porta e de outro programa (o dono nao tem a marca do jar nem do vite)', async () => {
    const m = criarMundo();
    await subir(m.d, lerOpcoes([]));
    m.portasOcupadas.add(8099); // alguém de fora segura a porta; donoDaPorta devolve null (marca diferente)

    const restos = await parar(m.d);

    expect(restos.join('; ')).toMatch(/porta 8099 \(da API\) ainda está ocupada/);
    expect(m.chamadas.filter((c) => c.startsWith('processos.parar:')).sort()).toEqual([
      'processos.parar:1000',
      'processos.parar:1001',
    ]);
  });
});
