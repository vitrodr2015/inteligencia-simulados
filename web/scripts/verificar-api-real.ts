// Verificação contra a API REAL, sem navegador. NÃO roda no CI nem no `npm run verificar`: precisa de uma API de pé.
//
//   VITE_API_BASE_URL=http://localhost:8099 npm run api:real
//
// Usa o MESMO cliente e os MESMOS módulos de sessão do app (armazenamento, bloqueio, canal, gerente), com um IndexedDB de
// teste em memória (fake-indexeddb) e SEM navigator.locks (o jsdom não tem: vale o fallback de exclusão mútua da aba).
// Só usa dados FICTÍCIOS: e-mail e senha aleatórios, gerados a cada execução. Nenhum token é impresso.
//
// O que NÃO dá para provar aqui, sem navegador, fica para a fatia 8 (Playwright): o CORS do navegador, os Web Locks entre abas
// de verdade, o IndexedDB real e o BroadcastChannel entre abas de verdade.
import { describe, expect, it } from 'vitest';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import { ErroDaApi } from '../src/api/erro';
import { criarArmazenamento } from '../src/sessao/armazenamento';
import { criarBloqueio } from '../src/sessao/bloqueio';
import { criarCanal } from '../src/sessao/canal';
import { criarGerente } from '../src/sessao/gerente';

const BASE = baseUrlConfigurada();
const aleatorio = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const EMAIL = `aluno.${aleatorio(6)}@exemplo.invalid`;
const SENHA = `Aa1-${aleatorio(12)}`;
const NOME = 'Aluno Ficticio da Verificacao';
const NASCIMENTO = '2008-05-10';

function nota(texto: string) {
  process.stdout.write(`    [real] ${texto}\n`);
}

/** Uma "aba" nova: banco e memória próprios (ou o MESMO banco, se o nome for repetido = recarregar a página). */
function novaAba(banco: string) {
  const api = criarCliente(BASE);
  const armazenamento = criarArmazenamento(banco);
  const gerente = criarGerente({
    api,
    armazenamento,
    bloqueio: criarBloqueio(undefined), // sem navigator.locks: o fallback da aba
    canal: criarCanal(`canal-real-${banco}`),
  });
  api.use(gerente.middleware);
  return { api, armazenamento, gerente };
}

const CHAVES_USUARIO = ['criadoEm', 'dataNascimento', 'email', 'id', 'menor', 'nome', 'papel'];
const CHAVES_TOKENS = ['accessToken', 'expiresIn', 'refreshToken', 'tokenType'];

/** Confere o objeto devolvido pela API com o tipo gerado: chaves a mais ou a menos e o tipo de cada valor. */
function destoa(
  objeto: Record<string, unknown>,
  esperado: string[],
  tipos: Record<string, (v: unknown) => boolean>,
): string[] {
  const problemas: string[] = [];
  for (const chave of esperado) if (!(chave in objeto)) problemas.push(`falta ${chave}`);
  for (const chave of Object.keys(objeto))
    if (!esperado.includes(chave)) problemas.push(`sobra ${chave}`);
  for (const [chave, confere] of Object.entries(tipos)) {
    if (chave in objeto && !confere(objeto[chave])) problemas.push(`tipo de ${chave}`);
  }
  return problemas;
}
const ehTexto = (v: unknown) => typeof v === 'string' && v.length > 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function bruto(caminho: string, corpo: unknown, auth?: string) {
  return fetch(`${BASE}${caminho}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
    },
    body: JSON.stringify(corpo),
  });
}

describe('API real: cadastro, login, /me, renovação, logout', () => {
  it('deve ter a URL da API configurada', () => {
    expect(BASE).toMatch(/^http:\/\/localhost:\d+$/);
    nota(`API em ${BASE}`);
  });

  const principal = novaAba('banco-principal');
  let versaoDosTermos = '';
  let refreshAntesDoLogout = '';

  it('1. GET /termos/vigente', async () => {
    const termos = await buscarTermosVigentes(principal.api);
    expect(
      destoa(termos as unknown as Record<string, unknown>, ['url', 'versao'], {
        url: ehTexto,
        versao: ehTexto,
      }),
    ).toEqual([]);
    versaoDosTermos = termos.versao;
    nota(`200, versao e url presentes (campos conferidos com o tipo gerado: sem diferença)`);
  });

  it('2. cadastro (POST /auth/register) com a versão dos termos exibida', async () => {
    const usuario = await principal.gerente.cadastrar({
      nome: NOME,
      email: EMAIL,
      dataNascimento: NASCIMENTO,
      senha: SENHA,
      aceiteTermosVersao: versaoDosTermos,
    });
    expect(
      destoa(usuario as unknown as Record<string, unknown>, CHAVES_USUARIO, {
        criadoEm: (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v),
        dataNascimento: (v) => v === NASCIMENTO,
        email: (v) => v === EMAIL,
        id: (v) => typeof v === 'string' && UUID.test(v),
        menor: (v) => typeof v === 'boolean',
        nome: (v) => v === NOME,
        papel: (v) => v === 'STUDENT',
      }),
    ).toEqual([]);
    nota('201 com o usuário (sem tokens); papel STUDENT; campos conferidos: sem diferença');
  });

  it('3. login (POST /auth/signin): access em memória e refresh no IndexedDB', async () => {
    await principal.gerente.entrar(EMAIL, SENHA);
    expect(principal.gerente.temAccess()).toBe(true);
    const sessao = await principal.armazenamento.lerSessao();
    expect(sessao?.refreshToken).toBeTruthy();
    expect(sessao?.atualizandoDesde).toBeNull();
    nota('200; access em memória; refresh gravado; sem marcador');
  });

  it('3b. o par de tokens tem os campos e tipos do contrato (signin direto)', async () => {
    const resposta = await bruto('/api/v1/auth/signin', { email: EMAIL, senha: SENHA });
    const tokens = (await resposta.json()) as Record<string, unknown>;
    expect(resposta.status).toBe(200);
    expect(
      destoa(tokens, CHAVES_TOKENS, {
        accessToken: ehTexto,
        refreshToken: ehTexto,
        expiresIn: (v) => v === 900,
        tokenType: (v) => v === 'Bearer',
      }),
    ).toEqual([]);
    nota('200; accessToken, refreshToken, expiresIn=900, tokenType=Bearer: sem diferença');
    // Encerra esta sessão extra para não deixar refresh vivo à toa.
    await bruto('/api/v1/auth/logout', { refreshToken: tokens.refreshToken });
  });

  it('4. GET /me com o access da memória', async () => {
    const usuario = await principal.gerente.carregarUsuario();
    expect(usuario.email).toBe(EMAIL);
    expect(usuario.nome).toBe(NOME);
    expect(usuario.papel).toBe('STUDENT');
    expect(UUID.test(usuario.id)).toBe(true);
    nota('200; e-mail em minúsculas, nome e papel conferem');
  });

  it('5. renovação forçada (POST /auth/refresh) e GET /me de novo', async () => {
    const antes = (await principal.armazenamento.lerSessao())?.refreshToken;
    expect(await principal.gerente.renovar()).toBe('renovado');
    const depois = await principal.armazenamento.lerSessao();
    expect(depois?.refreshToken).toBeTruthy();
    expect(depois?.refreshToken).not.toBe(antes); // rotação: o refresh mudou
    expect(depois?.atualizandoDesde).toBeNull();
    const usuario = await principal.gerente.carregarUsuario();
    expect(usuario.email).toBe(EMAIL);
    nota(
      '200; o refresh foi rotacionado (valor novo, sem marcador); GET /me com o access novo: 200',
    );
  });

  it('6. recarregar a página: GET /me sem access na memória vira 401 NAO_AUTENTICADO, UM refresh e UMA repetição', async () => {
    const recarregada = novaAba('banco-principal'); // mesmo IndexedDB, memória vazia
    expect(recarregada.gerente.temAccess()).toBe(false);

    const usuario = await recarregada.gerente.carregarUsuario();

    expect(usuario.email).toBe(EMAIL);
    expect(recarregada.gerente.temAccess()).toBe(true);
    nota(
      '401 real do servidor -> refresh -> repetição -> 200 (o 401 de rota protegida é NAO_AUTENTICADO)',
    );
  });

  it('7. restaurar a sessão ao abrir o app', async () => {
    const recarregada = novaAba('banco-principal');

    expect(await recarregada.gerente.restaurar()).toBe('restaurada');
    expect((await recarregada.gerente.carregarUsuario()).email).toBe(EMAIL);
    nota('restaurada com o refresh do IndexedDB; GET /me 200');
  });

  it('8. resposta perdida: reapresentar o MESMO refresh dentro da janela do servidor (D226 e D233)', async () => {
    const aba = novaAba('banco-da-resposta-perdida');
    await aba.gerente.entrar(EMAIL, SENHA);
    const gravada = await aba.armazenamento.lerSessao();
    const refresh = gravada?.refreshToken ?? '';
    // O servidor processa o refresh, mas a resposta nunca chega ao cliente (simulado: pedido direto, resposta descartada).
    const perdida = await bruto('/api/v1/auth/refresh', { refreshToken: refresh });
    expect(perdida.status).toBe(200);
    await aba.armazenamento.gravarSessao({ refreshToken: refresh, atualizandoDesde: Date.now() });

    // O cliente reapresenta o refresh (dentro dos 20 s) e o servidor o aceita UMA vez, devolvendo um par novo.
    expect(await aba.gerente.renovar()).toBe('renovado');
    expect((await aba.gerente.carregarUsuario()).email).toBe(EMAIL);
    expect((await aba.armazenamento.lerSessao())?.refreshToken).not.toBe(refresh);
    nota(
      'refresh já rotacionado reapresentado dentro da janela: 200 com par novo (reaproveitamento); sessão segue válida',
    );
    await aba.gerente.sair();
  });

  it('9. erros reais: credencial errada igual para e-mail inexistente, e-mail duplicado, 400 com campos', async () => {
    const senhaErrada = await bruto('/api/v1/auth/signin', { email: EMAIL, senha: `${SENHA}x` });
    const inexistente = await bruto('/api/v1/auth/signin', {
      email: `nao.${aleatorio(4)}@exemplo.invalid`,
      senha: SENHA,
    });
    const corpoA = (await senhaErrada.json()) as Record<string, unknown>;
    const corpoB = (await inexistente.json()) as Record<string, unknown>;
    expect([senhaErrada.status, inexistente.status]).toEqual([401, 401]);
    expect([corpoA.codigo, corpoB.codigo]).toEqual([
      'CREDENCIAIS_INVALIDAS',
      'CREDENCIAIS_INVALIDAS',
    ]);
    expect(corpoA.mensagem).toBe(corpoB.mensagem);
    expect(
      destoa(corpoA, ['codigo', 'dataHora', 'erro', 'mensagem', 'status'], {
        codigo: ehTexto,
        dataHora: ehTexto,
        erro: ehTexto,
        mensagem: ehTexto,
        status: (v) => v === 401,
      }),
    ).toEqual([]);

    const duplicado = await principal.gerente
      .cadastrar({
        nome: NOME,
        email: EMAIL,
        dataNascimento: NASCIMENTO,
        senha: SENHA,
        aceiteTermosVersao: versaoDosTermos,
      })
      .catch((e: unknown) => e);
    expect(duplicado).toBeInstanceOf(ErroDaApi);
    expect([(duplicado as ErroDaApi).status, (duplicado as ErroDaApi).codigo]).toEqual([
      409,
      'EMAIL_DUPLICADO',
    ]);

    const invalido = await principal.gerente
      .cadastrar({
        nome: 'x',
        email: 'isto-nao-e-email',
        dataNascimento: '2999-01-01',
        senha: 'curta',
        aceiteTermosVersao: versaoDosTermos,
      })
      .catch((e: unknown) => e);
    expect(invalido).toBeInstanceOf(ErroDaApi);
    const campos = (invalido as ErroDaApi).campos.map((c) => c.campo).sort();
    expect((invalido as ErroDaApi).codigo).toBe('VALIDACAO_FALHOU');
    expect(campos).toEqual(['dataNascimento', 'email', 'nome', 'senha']);

    // A versão dos termos é conferida à parte: com os outros campos válidos e a versão errada, vê-se como o erro chega.
    const versaoErrada = await bruto('/api/v1/auth/register', {
      nome: NOME,
      email: 'outro.' + aleatorio(4) + '@exemplo.invalid',
      dataNascimento: NASCIMENTO,
      senha: SENHA,
      aceiteTermosVersao: 'versao-que-nao-existe',
    });
    const corpoVersao = (await versaoErrada.json()) as {
      codigo?: string;
      campos?: { campo: string }[];
    };
    nota(
      'versão dos termos errada (demais campos válidos): ' +
        versaoErrada.status +
        ' ' +
        String(corpoVersao.codigo) +
        ' campos=' +
        JSON.stringify((corpoVersao.campos ?? []).map((c) => c.campo)),
    );
    expect(versaoErrada.status).toBe(400);
    nota(
      '401 CREDENCIAIS_INVALIDAS igual (status, código e mensagem) para senha errada e e-mail inexistente',
    );
    nota('409 EMAIL_DUPLICADO; 400 VALIDACAO_FALHOU com campos: ' + campos.join(', '));
  });

  it('10. logout (POST /auth/logout): apaga a sessão local e GET /me volta 401', async () => {
    refreshAntesDoLogout = (await principal.armazenamento.lerSessao())?.refreshToken ?? '';
    expect(refreshAntesDoLogout).not.toBe('');

    await principal.gerente.sair();

    expect(await principal.armazenamento.lerSessao()).toBeNull();
    expect(principal.gerente.temAccess()).toBe(false);
    const depois = await principal.gerente.carregarUsuario().catch((e: unknown) => e);
    expect(depois).toBeInstanceOf(ErroDaApi);
    expect([(depois as ErroDaApi).status, (depois as ErroDaApi).codigo]).toEqual([
      401,
      'NAO_AUTENTICADO',
    ]);
    nota(
      'sessão local apagada; GET /me sem sessão: 401 NAO_AUTENTICADO e sem nenhum refresh enviado',
    );
  });

  it('11. o refresh usado no logout deixou de valer (401 TOKEN_INVALIDO, sem derrubar as outras sessões)', async () => {
    // Outra sessão do mesmo usuário, aberta ANTES do logout dela, para provar que o logout revoga só o refresh enviado (D135).
    const outra = await bruto('/api/v1/auth/signin', { email: EMAIL, senha: SENHA });
    const par = (await outra.json()) as { accessToken: string; refreshToken: string };

    const revogado = await bruto('/api/v1/auth/refresh', { refreshToken: refreshAntesDoLogout });
    const corpo = (await revogado.json()) as { codigo?: string };
    expect([revogado.status, corpo.codigo]).toEqual([401, 'TOKEN_INVALIDO']);

    const outraSegueValendo = await bruto('/api/v1/auth/refresh', {
      refreshToken: par.refreshToken,
    });
    expect(outraSegueValendo.status).toBe(200); // o 401 acima NÃO revogou tudo (logout revogado não é reuso)
    nota(
      'refresh do logout: 401 TOKEN_INVALIDO; outra sessão do mesmo usuário segue valendo (200)',
    );
  });

  it('12. o logout NÃO derruba o access vivo (D135): vale até vencer', async () => {
    const entrada = await bruto('/api/v1/auth/signin', { email: EMAIL, senha: SENHA });
    const par = (await entrada.json()) as { accessToken: string; refreshToken: string };
    const logout = await bruto('/api/v1/auth/logout', { refreshToken: par.refreshToken });
    expect(logout.status).toBe(204);

    const comAccessVivo = await fetch(BASE + '/api/v1/me', {
      headers: { Authorization: 'Bearer ' + par.accessToken },
    });
    nota(
      'GET /me com o access emitido antes do logout: ' +
        comAccessVivo.status +
        ' (D135: vale até vencer, no máximo 15 min)',
    );
    expect(comAccessVivo.status).toBe(200);
  });
});
