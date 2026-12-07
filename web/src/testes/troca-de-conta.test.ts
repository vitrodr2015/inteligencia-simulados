import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { SessaoDeOutraConta, type MotivoDoEncerramento } from '../sessao/gerente';
import {
  criarAba,
  criarGerenciadorDeMentira,
  EMAIL_FICTICIO,
  parDeTokens,
  SENHA_FICTICIA,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// Troca de conta entre abas (D245). Computador compartilhado: o aluno A está numa aba, o aluno B entra em outra e sobrescreve o
// refresh no IndexedDB. A aba do A nunca pode usar o refresh do B e virar o B em silêncio. Dados FICTÍCIOS.

const SIGNIN = url('/api/v1/auth/signin');
const REFRESH = url('/api/v1/auth/refresh');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');

const CONTA_A = {
  ...USUARIO_FICTICIO,
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  nome: 'Aluna A',
};
const CONTA_B = {
  ...USUARIO_FICTICIO,
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  nome: 'Aluno B',
};
const EMAIL_B = 'b.' + EMAIL_FICTICIO;

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

/** Números dos tokens: conta A = 1 (e 11 depois de renovar); conta B = 2 (e 12). */
function servidorComDuasContas() {
  const chamadas = { refresh: [] as string[], logout: [] as string[] };
  const dono = (n: number) => (n % 10 === 1 ? CONTA_A : CONTA_B);
  servidor.use(
    http.post(SIGNIN, async ({ request }) => {
      const { email } = (await request.json()) as { email: string };
      return HttpResponse.json(parDeTokens(email === EMAIL_B ? 2 : 1));
    }),
    http.get(ME, ({ request }) => {
      const n = Number(/(\d+)$/.exec(request.headers.get('Authorization') ?? '')?.[1]);
      return HttpResponse.json(dono(n));
    }),
    http.post(REFRESH, async ({ request }) => {
      const { refreshToken } = (await request.json()) as { refreshToken: string };
      chamadas.refresh.push(refreshToken);
      return HttpResponse.json(parDeTokens(Number(/(\d+)$/.exec(refreshToken)?.[1]) + 10));
    }),
    http.post(LOGOUT, async ({ request }) => {
      const { refreshToken } = (await request.json()) as { refreshToken: string };
      chamadas.logout.push(refreshToken);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return chamadas;
}

type Aba = ReturnType<typeof criarAba>;
const entrarComo = (aba: Aba, email: string) => aba.gerente.entrar(email, SENHA_FICTICIA);
const motivos = (aba: Aba) => {
  const lista: MotivoDoEncerramento[] = [];
  aba.gerente.aoEncerrar((m) => lista.push(m));
  return lista;
};

describe('o registro da sessão guarda a conta', () => {
  it('deve gravar o id da conta no registro e avisar as outras abas com o evento "entrou" (só o id, nunca token)', async () => {
    const canal = 'canal-do-entrou';
    const aba = criarAba({ canal });
    const espiao = new BroadcastChannel(canal);
    const mensagens: unknown[] = [];
    espiao.onmessage = (evento: MessageEvent<unknown>) => mensagens.push(evento.data);
    servidorComDuasContas();

    await entrarComo(aba, EMAIL_FICTICIO);

    expect((await aba.armazenamento.lerSessao())?.contaId).toBe(CONTA_A.id);
    await vi.waitFor(() => expect(mensagens).toHaveLength(1));
    expect(mensagens).toEqual([{ tipo: 'entrou', contaId: CONTA_A.id }]);
    expect(JSON.stringify(mensagens)).not.toMatch(/ficticio|token|Bearer|refresh|access/i);
    espiao.close();
  });

  it('deve não abrir a sessão (nem gravar nada) quando o perfil do signin não vem, e revogar o refresh', async () => {
    const aba = criarAba();
    const chamadas = servidorComDuasContas();
    servidor.use(http.get(ME, () => new HttpResponse(null, { status: 500 })));

    await expect(entrarComo(aba, EMAIL_FICTICIO)).rejects.toMatchObject({ status: 500 });

    expect(aba.gerente.temAccess()).toBe(false);
    expect(await aba.armazenamento.lerSessao()).toBeNull();
    expect(chamadas.logout).toEqual([TOKEN_DE_REFRESH(1)]);
  });

  it('deve gravar o id numa sessão ANTIGA (sem conta) depois da renovação e do GET /me, e avisar as outras abas', async () => {
    const canal = 'canal-da-migracao';
    const aba = criarAba({ canal });
    const espiao = new BroadcastChannel(canal);
    const mensagens: unknown[] = [];
    espiao.onmessage = (evento: MessageEvent<unknown>) => mensagens.push(evento.data);
    servidorComDuasContas();
    // Registro no formato antigo: sem contaId.
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(1),
      atualizandoDesde: null,
    });

    expect(await aba.gerente.restaurar()).toBe('restaurada');
    expect((await aba.armazenamento.lerSessao())?.contaId).toBeUndefined();
    const usuario = await aba.gerente.carregarUsuario();

    expect(usuario.id).toBe(CONTA_A.id);
    expect(await aba.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(11),
      atualizandoDesde: null,
      contaId: CONTA_A.id,
    });
    await vi.waitFor(() => expect(mensagens).toEqual([{ tipo: 'entrou', contaId: CONTA_A.id }]));
    espiao.close();
  });

  it('deve manter a conta no registro quando o refresh é renovado', async () => {
    const aba = criarAba();
    servidorComDuasContas();
    await entrarComo(aba, EMAIL_FICTICIO);

    await aba.gerente.renovar();

    expect(await aba.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(11),
      atualizandoDesde: null,
      contaId: CONTA_A.id,
    });
  });
});

describe('troca de conta entre abas', () => {
  it('deve fazer a aba do A perder a sessão quando chega o evento "entrou" do B, sem tocar no registro do B', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const canal = 'canal-compartilhado-da-troca';
    const abaA = criarAba({ gerenciador, canal });
    const abaB = criarAba({ gerenciador, canal });
    const chamadas = servidorComDuasContas();
    const naA = motivos(abaA);
    await entrarComo(abaA, EMAIL_FICTICIO);
    expect(abaA.gerente.temAccess()).toBe(true);

    await entrarComo(abaB, EMAIL_B);

    await vi.waitFor(() => expect(naA).toEqual(['outra-conta']));
    expect(abaA.gerente.temAccess()).toBe(false);
    expect(abaB.gerente.temAccess()).toBe(true); // a aba do B segue logada
    expect(await abaB.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(2),
      atualizandoDesde: null,
      contaId: CONTA_B.id,
    });
    expect(chamadas.refresh).toEqual([]);
    expect(chamadas.logout).toEqual([]);
  });

  it('deve fazer a aba do A perder a sessão na PRÓXIMA renovação, sem enviar o refresh do B, quando o evento não chega', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const abaA = criarAba({ gerenciador }); // canais diferentes: o evento não chega
    const abaB = criarAba({ gerenciador });
    const chamadas = servidorComDuasContas();
    const naA = motivos(abaA);
    await entrarComo(abaA, EMAIL_FICTICIO);
    await entrarComo(abaB, EMAIL_B);
    expect(abaA.gerente.temAccess()).toBe(true); // ainda não soube

    expect(await abaA.gerente.renovar()).toBe('perdida');

    expect(naA).toEqual(['outra-conta']);
    expect(abaA.gerente.temAccess()).toBe(false);
    expect(chamadas.refresh).toEqual([]); // o refresh do B nunca foi enviado
    expect(await abaB.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(2),
      atualizandoDesde: null,
      contaId: CONTA_B.id,
    });
    // e a aba do B continua renovando normalmente com o refresh dela
    expect(await abaB.gerente.renovar()).toBe('renovado');
    expect(chamadas.refresh).toEqual([TOKEN_DE_REFRESH(2)]);
  });

  it('deve fazer a aba do A perder a sessão quando um 401 a leva a renovar e o registro é do B', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const abaA = criarAba({ gerenciador });
    const abaB = criarAba({ gerenciador });
    const chamadas = servidorComDuasContas();
    await entrarComo(abaA, EMAIL_FICTICIO);
    await entrarComo(abaB, EMAIL_B);
    // O access do A venceu: o servidor responde 401 ao /me dela.
    servidor.use(
      http.get(ME, () =>
        HttpResponse.json({ codigo: 'NAO_AUTENTICADO', status: 401 }, { status: 401 }),
      ),
    );

    await expect(abaA.gerente.carregarUsuario()).rejects.toMatchObject({ status: 401 });

    expect(chamadas.refresh).toEqual([]);
    expect(abaA.gerente.temAccess()).toBe(false);
    expect((await abaB.armazenamento.lerSessao())?.contaId).toBe(CONTA_B.id);
  });

  it('deve NÃO renovar, nem por um 401 tardio, depois de perder a sessão por outra conta (a aba não vira o B)', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const canal = 'canal-da-renovacao-tardia';
    const abaA = criarAba({ gerenciador, canal });
    const abaB = criarAba({ gerenciador, canal });
    const chamadas = servidorComDuasContas();
    const naA = motivos(abaA);
    await entrarComo(abaA, EMAIL_FICTICIO);
    await entrarComo(abaB, EMAIL_B);
    await vi.waitFor(() => expect(naA).toEqual(['outra-conta']));
    const registroDoB = await abaB.armazenamento.lerSessao();

    // Uma renovação que só chega agora (por exemplo, uma consulta que voltou 401) não pode usar o refresh do B.
    expect(await abaA.gerente.renovar()).toBe('perdida');
    servidor.use(
      http.get(ME, () =>
        HttpResponse.json({ codigo: 'NAO_AUTENTICADO', status: 401 }, { status: 401 }),
      ),
    );
    await expect(abaA.gerente.carregarUsuario()).rejects.toMatchObject({ status: 401 });

    expect(chamadas.refresh).toEqual([]);
    expect(abaA.gerente.temAccess()).toBe(false);
    expect(await abaB.armazenamento.lerSessao()).toEqual(registroDoB);
  });

  it('deve NÃO virar o B depois de o A sair e o B entrar em outra aba (renovação tardia da aba do A)', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const abaA = criarAba({ gerenciador }); // sem canal em comum: nenhum aviso chega
    const abaB = criarAba({ gerenciador });
    const chamadas = servidorComDuasContas();
    await entrarComo(abaA, EMAIL_FICTICIO);
    await abaA.gerente.sair();
    await entrarComo(abaB, EMAIL_B);

    expect(await abaA.gerente.renovar()).toBe('perdida');

    expect(chamadas.refresh).toEqual([]);
    expect(abaA.gerente.temAccess()).toBe(false);
    expect((await abaB.armazenamento.lerSessao())?.contaId).toBe(CONTA_B.id);
  });

  it('deve voltar a renovar quando o aluno entra de novo ou a sessão é restaurada de propósito', async () => {
    const aba = criarAba();
    const chamadas = servidorComDuasContas();
    await entrarComo(aba, EMAIL_FICTICIO);
    await aba.gerente.perderSessao();
    expect(await aba.gerente.renovar()).toBe('perdida');

    await entrarComo(aba, EMAIL_FICTICIO); // login explícito reabre a aba
    expect(await aba.gerente.renovar()).toBe('renovado');
    await aba.gerente.perderSessao();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(1),
      atualizandoDesde: null,
      contaId: CONTA_A.id,
    });
    expect(await aba.gerente.restaurar()).toBe('restaurada'); // restauração explícita também
    expect(chamadas.refresh).toEqual([TOKEN_DE_REFRESH(1), TOKEN_DE_REFRESH(1)]); // o do login novo e o da restauração
  });

  it('deve ignorar o evento "entrou" de uma aba da MESMA conta', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const canal = 'canal-da-mesma-conta';
    const aba1 = criarAba({ gerenciador, canal });
    const aba2 = criarAba({ gerenciador, canal });
    servidorComDuasContas();
    const na1 = motivos(aba1);
    await entrarComo(aba1, EMAIL_FICTICIO);

    await entrarComo(aba2, EMAIL_FICTICIO);
    await esperar(40);

    expect(na1).toEqual([]);
    expect(aba1.gerente.temAccess()).toBe(true);
  });

  it('deve ignorar o evento "entrou" numa aba que não está logada (sem aviso falso no login)', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const canal = 'canal-da-aba-anonima';
    const anonima = criarAba({ gerenciador, canal });
    const abaB = criarAba({ gerenciador, canal });
    servidorComDuasContas();
    const naAnonima = motivos(anonima);

    await entrarComo(abaB, EMAIL_B);
    await esperar(40);

    expect(naAnonima).toEqual([]);
  });

  it('deve manter o registro do B quando a aba do A perde a sessão por outro motivo (e não avisar as outras abas)', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const canal = 'canal-da-perda-do-a';
    const abaA = criarAba({ gerenciador, canal });
    const abaB = criarAba({ gerenciador });
    servidorComDuasContas();
    await entrarComo(abaA, EMAIL_FICTICIO);
    await entrarComo(abaB, EMAIL_B);
    const espiao = new BroadcastChannel(canal);
    const mensagens: unknown[] = [];
    espiao.onmessage = (evento: MessageEvent<unknown>) => mensagens.push(evento.data);

    await abaA.gerente.perderSessao();

    expect(await abaB.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(2),
      atualizandoDesde: null,
      contaId: CONTA_B.id,
    });
    await esperar(40);
    expect(mensagens).toEqual([]);
    espiao.close();
  });

  it('deve manter o registro do B e não revogar o refresh dele quando a aba do A faz logout', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const canal = 'canal-do-logout-do-a';
    const abaA = criarAba({ gerenciador, canal });
    const abaB = criarAba({ gerenciador });
    const chamadas = servidorComDuasContas();
    await entrarComo(abaA, EMAIL_FICTICIO);
    await entrarComo(abaB, EMAIL_B);
    const espiao = new BroadcastChannel(canal);
    const mensagens: unknown[] = [];
    espiao.onmessage = (evento: MessageEvent<unknown>) => mensagens.push(evento.data);

    await abaA.gerente.sair();
    await esperar(40);

    expect(mensagens).toEqual([]); // o aviso de logout derrubaria a sessão do B
    espiao.close();
    expect(chamadas.logout).toEqual([]); // o refresh do B não foi revogado
    expect(abaA.gerente.temAccess()).toBe(false);
    expect(await abaB.armazenamento.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(2),
      atualizandoDesde: null,
      contaId: CONTA_B.id,
    });
    expect(abaB.gerente.temAccess()).toBe(true);
  });

  it('deve apagar o registro e revogar o refresh quando o logout é da própria conta', async () => {
    const aba = criarAba();
    const chamadas = servidorComDuasContas();
    await entrarComo(aba, EMAIL_FICTICIO);

    await aba.gerente.sair();

    expect(chamadas.logout).toEqual([TOKEN_DE_REFRESH(1)]);
    expect(await aba.armazenamento.lerSessao()).toBeNull();
  });

  it('deve perder a sessão (sem apagar o registro) quando o GET /me mostra que o registro é de outra conta', async () => {
    const aba = criarAba();
    servidorComDuasContas();
    // Registro do B; esta aba renova com ele e o /me devolve o A (cenário forçado, para cobrir o ramo).
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(2),
      atualizandoDesde: null,
      contaId: CONTA_B.id,
    });
    servidor.use(http.get(ME, () => HttpResponse.json(CONTA_A)));
    const naAba = motivos(aba);
    await aba.gerente.restaurar();

    await expect(aba.gerente.carregarUsuario()).rejects.toBeInstanceOf(SessaoDeOutraConta);

    expect(naAba).toEqual(['outra-conta']);
    expect(aba.gerente.temAccess()).toBe(false);
    expect((await aba.armazenamento.lerSessao())?.contaId).toBe(CONTA_B.id);
  });
});
