import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { ErroDaApi } from '../api/erro';
import {
  ErroDeRenovacao,
  LIMITE_DO_MARCADOR_MS,
  type MotivoDoEncerramento,
} from '../sessao/gerente';
import {
  criarAba,
  criarGerenciadorDeMentira,
  EMAIL_FICTICIO,
  erroDaApi,
  parDeTokens,
  relogio,
  SENHA_FICTICIA,
  TOKEN_DE_ACESSO,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');
const TENTATIVAS = url('/api/v1/tentativas');

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

/** Servidor de refresh que rotaciona: o n-ésimo pedido devolve o par n. Guarda o que recebeu e quantos voavam juntos. */
function refreshQueRotaciona(atrasoMs = 0) {
  const recebidos: string[] = [];
  let emVoo = 0;
  let maximoEmVoo = 0;
  servidor.use(
    http.post(REFRESH, async ({ request }) => {
      const { refreshToken } = (await request.json()) as { refreshToken: string };
      emVoo++;
      maximoEmVoo = Math.max(maximoEmVoo, emVoo);
      recebidos.push(refreshToken);
      await esperar(atrasoMs);
      emVoo--;
      return HttpResponse.json(parDeTokens(recebidos.length));
    }),
  );
  return {
    recebidos,
    get maximoEmVoo() {
      return maximoEmVoo;
    },
  };
}

async function comSessao(
  aba: ReturnType<typeof criarAba>,
  n = 0,
  atualizandoDesde: number | null = null,
) {
  await aba.armazenamento.gravarSessao({ refreshToken: TOKEN_DE_REFRESH(n), atualizandoDesde });
}

describe('renovação do access token (POST /auth/refresh)', () => {
  it('deve gravar o par novo, guardar o access só em memória e limpar o marcador', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const servidorDeRefresh = refreshQueRotaciona();

    expect(await aba.gerente.renovar()).toBe('renovado');

    expect(servidorDeRefresh.recebidos).toEqual([TOKEN_DE_REFRESH(0)]);
    expect(aba.gerente.temAccess()).toBe(true);
    expect(await aba.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(1),
      atualizandoDesde: null,
    });
  });

  it('deve dividir UMA requisição entre várias renovações concorrentes da mesma aba (single-flight)', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const servidorDeRefresh = refreshQueRotaciona(10);

    const resultados = await Promise.all(Array.from({ length: 6 }, () => aba.gerente.renovar()));

    expect(resultados).toEqual(Array(6).fill('renovado'));
    expect(servidorDeRefresh.recebidos).toHaveLength(1);
  });

  it('deve permitir uma renovação nova depois que a anterior terminou', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const servidorDeRefresh = refreshQueRotaciona();

    await aba.gerente.renovar();
    await aba.gerente.renovar();

    expect(servidorDeRefresh.recebidos).toEqual([TOKEN_DE_REFRESH(0), TOKEN_DE_REFRESH(1)]);
  });

  it('deve fazer um refresh por vez entre duas abas e a segunda usar o refresh que a primeira gravou', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const abaA = criarAba({ gerenciador });
    const abaB = criarAba({ gerenciador });
    await comSessao(abaA);
    const servidorDeRefresh = refreshQueRotaciona(25);

    const [a, b] = await Promise.all([abaA.gerente.renovar(), abaB.gerente.renovar()]);

    expect([a, b]).toEqual(['renovado', 'renovado']);
    expect(servidorDeRefresh.maximoEmVoo).toBe(1);
    // A segunda aba RELEU o IndexedDB dentro do bloqueio: usou o refresh novo, não o que tinha na memória.
    expect(servidorDeRefresh.recebidos).toEqual([TOKEN_DE_REFRESH(0), TOKEN_DE_REFRESH(1)]);
    expect(gerenciador.pedidos).toEqual(['simulados-etec-refresh', 'simulados-etec-refresh']);
  });

  it('deve usar o refresh gravado por OUTRA aba e não o que esta aba tinha na memória', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const abaA = criarAba({ gerenciador });
    const abaB = criarAba({ gerenciador });
    await comSessao(abaA);
    const servidorDeRefresh = refreshQueRotaciona();

    await abaB.gerente.renovar(); // B rotaciona: refresh 0 -> 1 (e "lembra" o 1)
    await abaA.gerente.renovar(); // A relê o IndexedDB, usa o 1 e grava o 2
    await abaB.gerente.renovar(); // B tem de usar o 2 (gravado por A), não o 1 que ficou na memória dela

    expect(servidorDeRefresh.recebidos).toEqual([
      TOKEN_DE_REFRESH(0),
      TOKEN_DE_REFRESH(1),
      TOKEN_DE_REFRESH(2),
    ]);
  });

  it('deve renovar também com o fallback de exclusão mútua (sem navigator.locks)', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const servidorDeRefresh = refreshQueRotaciona(5);

    await aba.gerente.renovar();

    expect(servidorDeRefresh.recebidos).toHaveLength(1);
  });

  it('deve dar perda de sessão quando não há sessão gravada, sem chamar a API', async () => {
    const aba = criarAba();

    expect(await aba.gerente.renovar()).toBe('perdida');
    expect(aba.gerente.temAccess()).toBe(false);
  });
});

describe('regra dos ~20 s (D233 e D241)', () => {
  it('deve gravar o marcador ANTES de enviar e reapresentar o MESMO refresh dentro dos 20 s depois de uma falha de rede', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const t0 = relogio.agora;
    let chamadas = 0;
    const recebidos: string[] = [];
    let marcadorVistoPeloServidor: number | null | undefined;
    servidor.use(
      http.post(REFRESH, async ({ request }) => {
        chamadas++;
        recebidos.push(((await request.json()) as { refreshToken: string }).refreshToken);
        if (chamadas === 1) {
          marcadorVistoPeloServidor = (await aba.armazenamento.lerSessao())?.atualizandoDesde;
          return HttpResponse.error();
        }
        return HttpResponse.json(parDeTokens(5));
      }),
    );

    await expect(aba.gerente.renovar()).rejects.toBeInstanceOf(ErroDeRenovacao);
    expect(marcadorVistoPeloServidor).toBe(t0);
    expect((await aba.armazenamento.lerSessao())?.atualizandoDesde).toBe(t0);

    relogio.agora = t0 + 10_000;
    expect(await aba.gerente.renovar()).toBe('renovado');

    expect(recebidos).toEqual([TOKEN_DE_REFRESH(0), TOKEN_DE_REFRESH(0)]);
    expect(await aba.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(5),
      atualizandoDesde: null,
    });
  });

  it('deve manter o marcador do PRIMEIRO envio nas repetições', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const t0 = relogio.agora;
    servidor.use(http.post(REFRESH, () => HttpResponse.error()));

    await expect(aba.gerente.renovar()).rejects.toBeInstanceOf(ErroDeRenovacao);
    relogio.agora = t0 + 8_000;
    await expect(aba.gerente.renovar()).rejects.toBeInstanceOf(ErroDeRenovacao);

    expect((await aba.armazenamento.lerSessao())?.atualizandoDesde).toBe(t0);
  });

  it('deve apagar a sessão e ir ao login SEM chamar a API quando o marcador tem mais de 20 s', async () => {
    const aba = criarAba();
    await comSessao(aba, 0, relogio.agora - (LIMITE_DO_MARCADOR_MS + 1));
    // Sem handler no msw: qualquer requisição à API falha o teste (onUnhandledFrame: 'error').
    const encerramentos: MotivoDoEncerramento[] = [];
    aba.gerente.aoEncerrar((motivo) => encerramentos.push(motivo));

    expect(await aba.gerente.renovar()).toBe('perdida');

    expect(await aba.armazenamento.lerSessao()).toBeNull();
    expect(aba.gerente.temAccess()).toBe(false);
    expect(encerramentos).toEqual(['perdida']);
  });

  it('deve ainda reapresentar o refresh quando o marcador tem exatamente 20 s', async () => {
    const aba = criarAba();
    await comSessao(aba, 0, relogio.agora - LIMITE_DO_MARCADOR_MS);
    const servidorDeRefresh = refreshQueRotaciona();

    expect(await aba.gerente.renovar()).toBe('renovado');
    expect(servidorDeRefresh.recebidos).toEqual([TOKEN_DE_REFRESH(0)]);
  });

  it('deve tratar uma resposta lenta como falha de rede e ir ao login só depois dos 20 s', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const t0 = relogio.agora;
    servidor.use(http.post(REFRESH, () => HttpResponse.error()));

    await expect(aba.gerente.renovar()).rejects.toBeInstanceOf(ErroDeRenovacao);
    relogio.agora = t0 + 25_000;

    expect(await aba.gerente.renovar()).toBe('perdida');
    expect(await aba.armazenamento.lerSessao()).toBeNull();
  });

  it('deve ir ao login quando o refresh é recusado com 401 TOKEN_INVALIDO, sem repetir o refresh', async () => {
    const aba = criarAba();
    await comSessao(aba);
    let chamadas = 0;
    servidor.use(
      http.post(REFRESH, () => {
        chamadas++;
        return erroDaApi(401, 'TOKEN_INVALIDO');
      }),
    );

    expect(await aba.gerente.renovar()).toBe('perdida');

    expect(chamadas).toBe(1);
    expect(await aba.armazenamento.lerSessao()).toBeNull();
    expect(aba.gerente.temAccess()).toBe(false);
  });

  it('deve devolver o marcador ao valor anterior no 429 e no 503 (o servidor não processou) e expor o Retry-After', async () => {
    for (const [status, codigo] of [
      [429, 'LIMITE_EXCEDIDO'],
      [503, 'RECURSO_OCUPADO'],
    ] as const) {
      const aba = criarAba();
      await comSessao(aba);
      servidor.use(http.post(REFRESH, () => erroDaApi(status, codigo, { retryAfter: 7 })));

      const erro = await aba.gerente.renovar().catch((e: unknown) => e);

      expect(erro).toBeInstanceOf(ErroDeRenovacao);
      expect((erro as ErroDeRenovacao).status).toBe(status);
      expect((erro as ErroDeRenovacao).esperarSegundos).toBe(7);
      expect((await aba.armazenamento.lerSessao())?.atualizandoDesde).toBeNull();
    }
  });

  it('deve manter o marcador num 500 (o servidor pode ter processado)', async () => {
    const aba = criarAba();
    await comSessao(aba);
    const t0 = relogio.agora;
    servidor.use(http.post(REFRESH, () => erroDaApi(500, 'ERRO_INTERNO')));

    await expect(aba.gerente.renovar()).rejects.toBeInstanceOf(ErroDeRenovacao);

    expect((await aba.armazenamento.lerSessao())?.atualizandoDesde).toBe(t0);
  });
});

describe('restauração da sessão ao abrir o app', () => {
  it('deve dizer "sem-sessao" e não chamar a API quando não há refresh gravado', async () => {
    const aba = criarAba();

    expect(await aba.gerente.restaurar()).toBe('sem-sessao');
  });

  it('deve renovar e dizer "restaurada" quando há refresh', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();

    expect(await aba.gerente.restaurar()).toBe('restaurada');
    expect(aba.gerente.temAccess()).toBe(true);
  });

  it('deve dizer "perdida" sem chamar a API quando o marcador gravado é antigo (recarregou depois dos 20 s)', async () => {
    const aba = criarAba();
    await comSessao(aba, 0, relogio.agora - 60_000);

    expect(await aba.gerente.restaurar()).toBe('perdida');
    expect(await aba.armazenamento.lerSessao()).toBeNull();
  });

  it('deve manter a sessão e lançar ErroDeRenovacao quando a rede cai na restauração', async () => {
    const aba = criarAba();
    await comSessao(aba);
    servidor.use(http.post(REFRESH, () => HttpResponse.error()));

    await expect(aba.gerente.restaurar()).rejects.toBeInstanceOf(ErroDeRenovacao);

    expect(await aba.armazenamento.lerSessao()).not.toBeNull();
  });
});

describe('middleware: access nas chamadas e renovação reativa (D242)', () => {
  it('deve anexar o access em chamadas autenticadas e NÃO anexar nas rotas /auth/*', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar(); // access em memória
    const cabecalhos: Record<string, string | null> = {};
    servidor.use(
      http.get(ME, ({ request }) => {
        // O 1º /me é o da chamada abaixo; o 2º é o do signin (D245), que já usa o access novo.
        if (cabecalhos.me === undefined) cabecalhos.me = request.headers.get('Authorization');
        else cabecalhos.meDoSignin = request.headers.get('Authorization');
        return HttpResponse.json(USUARIO_FICTICIO);
      }),
      http.post(SIGNIN, ({ request }) => {
        cabecalhos.signin = request.headers.get('Authorization');
        return HttpResponse.json(parDeTokens(9));
      }),
      http.post(LOGOUT, ({ request }) => {
        cabecalhos.logout = request.headers.get('Authorization');
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await aba.gerente.carregarUsuario();
    await aba.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA);
    await aba.gerente.sair();

    expect(cabecalhos.me).toBe(`Bearer ${TOKEN_DE_ACESSO(1)}`);
    expect(cabecalhos.meDoSignin).toBe(`Bearer ${TOKEN_DE_ACESSO(9)}`);
    expect(cabecalhos.signin).toBeNull();
    expect(cabecalhos.logout).toBeNull();
  });

  it('deve renovar UMA vez e repetir a chamada UMA vez quando recebe 401 NAO_AUTENTICADO', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    const usados: (string | null)[] = [];
    let renovacoes = 0;
    servidor.use(
      http.get(ME, ({ request }) => {
        const auth = request.headers.get('Authorization');
        usados.push(auth);
        return auth === `Bearer ${TOKEN_DE_ACESSO(2)}`
          ? HttpResponse.json(USUARIO_FICTICIO)
          : erroDaApi(401, 'NAO_AUTENTICADO');
      }),
      http.post(REFRESH, () => {
        renovacoes++;
        return HttpResponse.json(parDeTokens(2));
      }),
    );

    const usuario = await aba.gerente.carregarUsuario();

    expect(usuario.nome).toBe(USUARIO_FICTICIO.nome);
    expect(renovacoes).toBe(1);
    expect(usados).toEqual([`Bearer ${TOKEN_DE_ACESSO(1)}`, `Bearer ${TOKEN_DE_ACESSO(2)}`]);
  });

  it('deve repetir o corpo de uma chamada que não é idempotente (POST) depois de renovar', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    const corpos: unknown[] = [];
    servidor.use(
      http.post(TENTATIVAS, async ({ request }) => {
        corpos.push(await request.json());
        return corpos.length === 1
          ? erroDaApi(401, 'NAO_AUTENTICADO')
          : HttpResponse.json({}, { status: 201 });
      }),
      http.post(REFRESH, () => HttpResponse.json(parDeTokens(2))),
    );

    const resposta = await aba.api.POST('/api/v1/tentativas', {
      body: { provaId: '22222222-2222-4222-8222-222222222222' },
    });

    expect(resposta.response.status).toBe(201);
    expect(corpos).toEqual([
      { provaId: '22222222-2222-4222-8222-222222222222' },
      { provaId: '22222222-2222-4222-8222-222222222222' },
    ]);
  });

  it('deve dar perda de sessão quando a repetição também recebe 401, sem laço', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    let chamadasMe = 0;
    let renovacoes = 0;
    servidor.use(
      http.get(ME, () => {
        chamadasMe++;
        return erroDaApi(401, 'NAO_AUTENTICADO');
      }),
      http.post(REFRESH, () => {
        renovacoes++;
        return HttpResponse.json(parDeTokens(10 + renovacoes));
      }),
    );
    const encerramentos: MotivoDoEncerramento[] = [];
    aba.gerente.aoEncerrar((motivo) => encerramentos.push(motivo));

    const erro = await aba.gerente.carregarUsuario().catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(ErroDaApi);
    expect((erro as ErroDaApi).status).toBe(401);
    expect(chamadasMe).toBe(2); // a original e UMA repetição
    expect(renovacoes).toBe(1); // um refresh só
    expect(encerramentos).toEqual(['perdida']);
    expect(aba.gerente.temAccess()).toBe(false);
    expect(await aba.armazenamento.lerSessao()).toBeNull();
  });

  it('deve dar perda de sessão quando o refresh do 401 é recusado, sem repetir a chamada nem o refresh', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    let chamadasMe = 0;
    let renovacoes = 0;
    servidor.use(
      http.get(ME, () => {
        chamadasMe++;
        return erroDaApi(401, 'NAO_AUTENTICADO');
      }),
      http.post(REFRESH, () => {
        renovacoes++;
        return erroDaApi(401, 'TOKEN_INVALIDO');
      }),
    );

    await expect(aba.gerente.carregarUsuario()).rejects.toBeInstanceOf(ErroDaApi);

    expect(chamadasMe).toBe(1);
    expect(renovacoes).toBe(1);
    expect(aba.gerente.temAccess()).toBe(false);
  });

  it('deve dividir um refresh entre várias chamadas que recebem 401 ao mesmo tempo', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    let renovacoes = 0;
    servidor.use(
      http.get(ME, async ({ request }) => {
        await esperar(5);
        return request.headers.get('Authorization') === `Bearer ${TOKEN_DE_ACESSO(2)}`
          ? HttpResponse.json(USUARIO_FICTICIO)
          : erroDaApi(401, 'NAO_AUTENTICADO');
      }),
      http.post(REFRESH, async () => {
        renovacoes++;
        await esperar(20);
        return HttpResponse.json(parDeTokens(2));
      }),
    );

    const usuarios = await Promise.all([
      aba.gerente.carregarUsuario(),
      aba.gerente.carregarUsuario(),
      aba.gerente.carregarUsuario(),
    ]);

    expect(usuarios).toHaveLength(3);
    expect(renovacoes).toBe(1);
  });

  it('deve só repetir (sem novo refresh) quando outra chamada já renovou o access enquanto esta voava', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    let renovacoes = 0;
    let primeira = true;
    servidor.use(
      http.get(ME, async ({ request }) => {
        if (primeira) {
          primeira = false;
          // Enquanto esta chamada voa, outra renovação termina e troca o access da memória.
          await aba.gerente.renovar();
          return erroDaApi(401, 'NAO_AUTENTICADO');
        }
        return HttpResponse.json({
          ...USUARIO_FICTICIO,
          nome: request.headers.get('Authorization'),
        });
      }),
      http.post(REFRESH, () => {
        renovacoes++;
        return HttpResponse.json(parDeTokens(2));
      }),
    );

    const usuario = await aba.gerente.carregarUsuario();

    expect(renovacoes).toBe(1); // só a renovação "de fora", nenhuma extra causada pelo 401
    expect(usuario.nome).toBe(`Bearer ${TOKEN_DE_ACESSO(2)}`);
  });

  it('deve deixar passar 401 com outro código sem renovar', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    let renovacoes = 0;
    servidor.use(
      http.get(ME, () => erroDaApi(401, 'TOKEN_INVALIDO')),
      http.post(REFRESH, () => {
        renovacoes++;
        return HttpResponse.json(parDeTokens(2));
      }),
    );

    await expect(aba.gerente.carregarUsuario()).rejects.toMatchObject({ status: 401 });
    expect(renovacoes).toBe(0);
  });

  it('deve propagar a falha de rede do refresh feito por um 401, sem perder a sessão', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    servidor.use(
      http.get(ME, () => erroDaApi(401, 'NAO_AUTENTICADO')),
      http.post(REFRESH, () => HttpResponse.error()),
    );

    await expect(aba.gerente.carregarUsuario()).rejects.toBeInstanceOf(ErroDeRenovacao);

    expect(await aba.armazenamento.lerSessao()).not.toBeNull();
  });

  it('não deve repetir o signin nem tratar CREDENCIAIS_INVALIDAS como sessão perdida', async () => {
    const aba = criarAba();
    let chamadas = 0;
    servidor.use(
      http.post(SIGNIN, () => {
        chamadas++;
        return erroDaApi(401, 'CREDENCIAIS_INVALIDAS');
      }),
    );
    const encerramentos: MotivoDoEncerramento[] = [];
    aba.gerente.aoEncerrar((m) => encerramentos.push(m));

    const erro = await aba.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA).catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(ErroDaApi);
    expect((erro as ErroDaApi).codigo).toBe('CREDENCIAIS_INVALIDAS');
    expect(String((erro as Error).message)).not.toContain(SENHA_FICTICIA);
    expect(chamadas).toBe(1);
    expect(encerramentos).toEqual([]);
  });
});

describe('entrar e sair', () => {
  it('deve gravar o par do signin (access em memória, refresh no IndexedDB, sem marcador)', async () => {
    const aba = criarAba();
    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(4))),
      http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
    );

    await aba.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA);

    expect(aba.gerente.temAccess()).toBe(true);
    // O registro nasce já com o id da conta (D245).
    expect(await aba.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(4),
      atualizandoDesde: null,
      contaId: USUARIO_FICTICIO.id,
    });
  });

  it('deve chamar o logout com o refresh gravado e apagar a sessão local', async () => {
    const aba = criarAba();
    await comSessao(aba, 3);
    const recebidos: string[] = [];
    servidor.use(
      http.post(LOGOUT, async ({ request }) => {
        recebidos.push(((await request.json()) as { refreshToken: string }).refreshToken);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const encerramentos: MotivoDoEncerramento[] = [];
    aba.gerente.aoEncerrar((m) => encerramentos.push(m));

    await aba.gerente.sair();

    expect(recebidos).toEqual([TOKEN_DE_REFRESH(3)]);
    expect(await aba.armazenamento.lerSessao()).toBeNull();
    expect(aba.gerente.temAccess()).toBe(false);
    expect(encerramentos).toEqual(['sair']);
  });

  it('deve apagar a sessão local mesmo quando a rede está caída', async () => {
    const aba = criarAba();
    await comSessao(aba, 3);
    servidor.use(http.post(LOGOUT, () => HttpResponse.error()));

    await aba.gerente.sair();

    expect(await aba.armazenamento.lerSessao()).toBeNull();
    expect(aba.gerente.temAccess()).toBe(false);
  });

  it('deve apagar a sessão local mesmo quando o logout responde 500 ou 429', async () => {
    for (const resposta of [erroDaApi(500, 'ERRO_INTERNO'), erroDaApi(429, 'LIMITE_EXCEDIDO')]) {
      const aba = criarAba();
      await comSessao(aba, 3);
      servidor.use(http.post(LOGOUT, () => resposta.clone()));

      await aba.gerente.sair();

      expect(await aba.armazenamento.lerSessao()).toBeNull();
    }
  });

  it('deve sair sem chamar a API quando não há sessão', async () => {
    const aba = criarAba();

    await aba.gerente.sair();

    expect(aba.gerente.temAccess()).toBe(false);
  });

  it('deve zerar o access em memória, apagar a sessão e avisar quando a sessão é perdida', async () => {
    const aba = criarAba();
    await comSessao(aba);
    refreshQueRotaciona();
    await aba.gerente.renovar();
    expect(aba.gerente.temAccess()).toBe(true);
    const encerramentos: MotivoDoEncerramento[] = [];
    aba.gerente.aoEncerrar((m) => encerramentos.push(m));

    await aba.gerente.perderSessao();

    expect(aba.gerente.temAccess()).toBe(false);
    expect(await aba.armazenamento.lerSessao()).toBeNull();
    expect(encerramentos).toEqual(['perdida']);
  });
});

describe('aviso entre as abas (BroadcastChannel)', () => {
  it('deve avisar a outra aba no logout e na perda de sessão, sem token no canal', async () => {
    const canal = 'canal-compartilhado-do-teste';
    const abaA = criarAba({ canal });
    const abaB = criarAba({ canal });
    const espiao = new BroadcastChannel(canal);
    const mensagens: unknown[] = [];
    espiao.onmessage = (evento: MessageEvent<unknown>) => mensagens.push(evento.data);
    const naB: MotivoDoEncerramento[] = [];
    abaB.gerente.aoEncerrar((m) => naB.push(m));
    await comSessao(abaA, 3);
    refreshQueRotaciona();
    await abaB.gerente.renovar(); // B tem access em memória
    expect(abaB.gerente.temAccess()).toBe(true);
    servidor.use(http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })));

    await abaA.gerente.sair();
    await vi.waitFor(() => expect(naB).toEqual(['sair']));
    expect(abaB.gerente.temAccess()).toBe(false);

    await comSessao(abaA, 8);
    await abaA.gerente.perderSessao();
    await vi.waitFor(() => expect(naB).toEqual(['sair', 'perdida']));

    await vi.waitFor(() => expect(mensagens).toHaveLength(2));
    expect(mensagens).toEqual([{ tipo: 'encerrada' }, { tipo: 'perdida' }]);
    expect(JSON.stringify(mensagens)).not.toMatch(/ficticio|token|Bearer/i);
    espiao.close();
  });

  it('deve ignorar mensagem de formato desconhecido no canal', async () => {
    const canal = 'canal-de-formato-desconhecido';
    const aba = criarAba({ canal });
    const eventos: MotivoDoEncerramento[] = [];
    aba.gerente.aoEncerrar((m) => eventos.push(m));
    const intruso = new BroadcastChannel(canal);

    intruso.postMessage({ tipo: 'qualquer-coisa' });
    intruso.postMessage('texto');
    intruso.postMessage(null);
    await esperar(30);

    expect(eventos).toEqual([]);
    intruso.close();
  });
});

describe('o que nunca vai para o console', () => {
  it('deve não escrever token nem senha no console durante entrar, renovar, repetir e sair', async () => {
    const espioes = (['log', 'info', 'warn', 'error', 'debug'] as const).map((nivel) =>
      vi.spyOn(console, nivel).mockImplementation(() => undefined),
    );
    const aba = criarAba();
    let consultasDoPerfil = 0;
    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(1))),
      http.get(ME, ({ request }) =>
        // O 1º /me é o do signin (D245); o seguinte só aceita o access renovado.
        ++consultasDoPerfil === 1 ||
        request.headers.get('Authorization') === `Bearer ${TOKEN_DE_ACESSO(2)}`
          ? HttpResponse.json(USUARIO_FICTICIO)
          : erroDaApi(401, 'NAO_AUTENTICADO'),
      ),
      http.post(REFRESH, () => HttpResponse.json(parDeTokens(2))),
      http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
    );

    await aba.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA);
    await aba.gerente.carregarUsuario(); // 401 -> refresh -> repete
    await aba.gerente.sair();

    const tudo = espioes
      .flatMap((e) => e.mock.calls)
      .map((chamada) => JSON.stringify(chamada))
      .join('\n');
    expect(tudo).not.toContain('ficticio-');
    expect(tudo).not.toContain(SENHA_FICTICIA);
    expect(tudo).not.toContain('Bearer');
    for (const e of espioes) e.mockRestore();
  });
});
