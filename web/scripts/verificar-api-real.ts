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
import { openDB } from 'idb';
import { describe, expect, it, vi } from 'vitest';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import { GABARITO_DA_SEMENTE, type Semente } from '../e2e/seed';
import { obterSementeCompartilhada } from './semente-da-rodada';
import { criarRelogioDoServidor, type RelogioDoServidor } from '../src/relogio/relogioDoServidor';
import { ErroDaApi, tentativaIdDoErro } from '../src/api/erro';
import { buscarPaginaDeProvas, buscarTentativa, iniciarTentativa } from '../src/provas/api';
import { conferirTentativa, enviarFinalizar, enviarResposta } from '../src/tentativa/envio';
import { aindaAdotaveis, compararComOServidor } from '../src/tentativa/conferencia';
import { criarFimDoTempo } from '../src/tentativa/fimDoTempo';
import { criarFinalizador } from '../src/tentativa/finalizar';
import type { FilaDeRespostas } from '../src/tentativa/FilaDeRespostas';
import { criarFilaEmMemoria } from '../src/tentativa/filaEmMemoria';
import { resultadoDoEnvio } from '../src/tentativa/resultadoDoEnvio';
import { criarArmazenamentoDaFila } from '../src/fila/armazenamentoDaFila';
import { criarFilaPersistente } from '../src/fila/filaPersistente';
import { TEMPOS_PADRAO } from '../src/fila/persistenciaDaFila';
import { abrirBanco, criarArmazenamento } from '../src/sessao/armazenamento';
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
function novaAba(banco: string, relogio?: RelogioDoServidor) {
  const api = criarCliente(BASE);
  const armazenamento = criarArmazenamento(banco);
  const gerente = criarGerente({
    api,
    armazenamento,
    bloqueio: criarBloqueio(undefined), // sem navigator.locks: o fallback da aba
    canal: criarCanal(`canal-real-${banco}`),
    ...(relogio ? { relogio } : {}),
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

// ---------------------------------------------------------------------------------------------------------------------
// Fatia 3: lista de provas, iniciar tentativa, 409 com o tentativaId real, GET /tentativas/{id} e a troca de conta (bloco 1).
// A semente é criada pela própria API com o administrador do banco descartável (ADMIN_EMAIL e ADMIN_SENHA, só do ambiente).
// ---------------------------------------------------------------------------------------------------------------------

const CHAVES_PROVA_DO_ALUNO = [
  'ano',
  'banca',
  'duracaoMinutos',
  'fonteUrl',
  'id',
  'publicadaEm',
  'quantidadeQuestoes',
  'semestre',
  'titulo',
];
const CHAVES_PAGINA = ['conteudo', 'pagina', 'tamanho', 'totalElementos', 'totalPaginas'];
const CHAVES_TENTATIVA = [
  'finalizadaEm',
  'id',
  'iniciadaEm',
  'nota',
  'prazoEm',
  'provaId',
  'questoes',
  'respostas',
  'status',
  'tempoRestanteSegundos',
];
const CHAVES_QUESTAO_DA_TENTATIVA = [
  'alternativas',
  'enunciado',
  'grupoApoio',
  'imagemUrl',
  'ordem',
  'questaoId',
  'textoApoio',
  'versao',
];
const ehData = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v);
const ehUuid = (v: unknown) => typeof v === 'string' && UUID.test(v);
const ehTextoOuNulo = (v: unknown) => v === null || typeof v === 'string';
const ehInteiroOuNulo = (v: unknown) => v === null || Number.isInteger(v);

/** Cadastra e loga um aluno novo (e-mail e senha aleatórios e FICTÍCIOS) na aba dada. */
async function novoAluno(aba: ReturnType<typeof novaAba>) {
  const email = `aluno.${aleatorio(6)}@exemplo.invalid`;
  const senha = `Aa1-${aleatorio(12)}`;
  const termos = await buscarTermosVigentes(aba.api);
  await aba.gerente.cadastrar({
    nome: NOME,
    email,
    dataNascimento: NASCIMENTO,
    senha,
    aceiteTermosVersao: termos.versao,
  });
  const usuario = await aba.gerente.entrar(email, senha);
  return { email, senha, usuario };
}

/** UMA semente por rodada (a API recusa duas provas iguais): os grupos de passos a compartilham. */
let sementeDaRodada: Promise<Semente> | null = null;
const obterSemente = () => (sementeDaRodada ??= obterSementeCompartilhada(BASE));

describe('API real: provas, tentativas e troca de conta (fatia 3)', () => {
  const aluno = novaAba('banco-provas');
  let semente: Semente;
  let tentativaId = '';

  it('S1. semente fictícia criada pela API (matéria, subtópico, prova com 5 questões, gabarito, publicação, rascunho)', async () => {
    semente = await obterSemente();
    expect(ehUuid(semente.provaId)).toBe(true);
    expect(ehUuid(semente.rascunhoId)).toBe(true);
    nota(
      `semente criada: 1 matéria, 1 subtópico, 1 prova publicada com ${semente.quantidadeDeQuestoes} questões, 1 rascunho`,
    );
  });

  it('S2. cadastro e login do aluno (GET /me já lido no signin, D245)', async () => {
    const { usuario } = await novoAluno(aluno);
    expect(usuario.papel).toBe('STUDENT');
    const sessao = await aluno.armazenamento.lerSessao();
    expect(sessao?.contaId).toBe(usuario.id);
    nota('aluno logado; o registro da sessão guarda o id público da conta (o mesmo do /me)');
  });

  it('S3. GET /provas: a prova publicada aparece, o rascunho não, e os campos batem com o tipo gerado', async () => {
    const pagina = await buscarPaginaDeProvas(aluno.api, 0);
    const bruta = await aluno.api.GET('/api/v1/provas', { params: { query: { page: '0' } } });
    expect(bruta.response.status).toBe(200);
    expect(destoa(bruta.data as unknown as Record<string, unknown>, CHAVES_PAGINA, {})).toEqual([]);
    const ids = pagina.provas.map((p) => p.id);
    expect(ids).toContain(semente.provaId);
    expect(ids).not.toContain(semente.rascunhoId);
    const nossa = pagina.provas.find((p) => p.id === semente.provaId);
    expect(nossa).toBeDefined();
    expect(
      destoa(nossa as unknown as Record<string, unknown>, CHAVES_PROVA_DO_ALUNO, {
        ano: ehInteiroOuNulo,
        banca: ehTextoOuNulo,
        duracaoMinutos: (v) => v === semente.duracaoMinutos,
        fonteUrl: ehTextoOuNulo,
        id: ehUuid,
        publicadaEm: ehData,
        quantidadeQuestoes: (v) => v === semente.quantidadeDeQuestoes,
        semestre: ehInteiroOuNulo,
        titulo: (v) => v === semente.tituloDaProva,
      }),
    ).toEqual([]);
    expect(pagina.pagina).toBe(0);
    expect(pagina.totalElementos).toBeGreaterThanOrEqual(1);
    nota(
      `200; ${pagina.totalElementos} prova(s) publicada(s) (o rascunho não aparece); campos do DTO do aluno: sem diferença`,
    );
  });

  it('S4. GET /provas/{id}: o mesmo DTO da lista; o rascunho dá 404 PROVA_NAO_ENCONTRADA', async () => {
    const certa = await aluno.api.GET('/api/v1/provas/{id}', {
      params: { path: { id: semente.provaId } },
    });
    expect(certa.response.status).toBe(200);
    expect(
      destoa(certa.data as unknown as Record<string, unknown>, CHAVES_PROVA_DO_ALUNO, {}),
    ).toEqual([]);
    const rascunho = await aluno.api.GET('/api/v1/provas/{id}', {
      params: { path: { id: semente.rascunhoId } },
    });
    expect(rascunho.response.status).toBe(404);
    expect((rascunho.error as { codigo?: string }).codigo).toBe('PROVA_NAO_ENCONTRADA');
    nota(
      '200 com o mesmo DTO da lista (por isso o Iniciar fica na própria lista); rascunho: 404 PROVA_NAO_ENCONTRADA',
    );
  });

  it('S5. POST /tentativas: 201 com a tentativa inteira, 5 questões e NENHUM gabarito', async () => {
    const tentativa = await iniciarTentativa(aluno.api, semente.provaId);
    tentativaId = tentativa.id;
    expect(
      destoa(tentativa as unknown as Record<string, unknown>, CHAVES_TENTATIVA, {
        finalizadaEm: (v) => v === null,
        id: ehUuid,
        iniciadaEm: ehData,
        nota: (v) => v === null,
        prazoEm: ehData,
        provaId: (v) => v === semente.provaId,
        questoes: Array.isArray,
        respostas: (v) => Array.isArray(v) && v.length === 0,
        status: (v) => v === 'EM_ANDAMENTO',
        tempoRestanteSegundos: (v) =>
          typeof v === 'number' && v > 0 && v <= semente.duracaoMinutos * 60,
      }),
    ).toEqual([]);
    expect(tentativa.questoes).toHaveLength(semente.quantidadeDeQuestoes);
    for (const questao of tentativa.questoes) {
      expect(
        destoa(questao as unknown as Record<string, unknown>, CHAVES_QUESTAO_DA_TENTATIVA, {
          alternativas: (v) => Array.isArray(v) && v.length === 5,
          enunciado: ehTexto,
          grupoApoio: ehInteiroOuNulo,
          imagemUrl: ehTextoOuNulo,
          ordem: Number.isInteger,
          questaoId: ehUuid,
          textoApoio: ehTextoOuNulo,
          versao: Number.isInteger,
        }),
      ).toEqual([]);
    }
    // A tentativa em andamento nunca traz gabarito, explicação nem "correta" (D192 e D75).
    expect(JSON.stringify(tentativa)).not.toMatch(/gabarito|explicacao|correta/i);
    nota(
      '201; 5 questões; campos conferidos: sem diferença; nenhum gabarito nem explicação no JSON',
    );
  });

  it('S6. POST /tentativas de novo: 409 TENTATIVA_EM_ANDAMENTO com o tentativaId REAL', async () => {
    const erro = await iniciarTentativa(aluno.api, semente.provaId).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDaApi);
    const erroDaApi = erro as ErroDaApi;
    expect(erroDaApi.status).toBe(409);
    expect(erroDaApi.codigo).toBe('TENTATIVA_EM_ANDAMENTO');
    expect(tentativaIdDoErro(erroDaApi)).toBe(tentativaId);
    nota(
      '409 TENTATIVA_EM_ANDAMENTO; detalhes.tentativaId é um UUID e é o da tentativa criada no passo S5',
    );
  });

  it('S7. GET /tentativas/{id}: a mesma tentativa; id de outra pessoa ou inexistente dá 404', async () => {
    const lida = await buscarTentativa(aluno.api, tentativaId);
    expect(lida.id).toBe(tentativaId);
    expect(lida.status).toBe('EM_ANDAMENTO');
    expect(lida.questoes).toHaveLength(semente.quantidadeDeQuestoes);
    const inexistente = await aluno.api.GET('/api/v1/tentativas/{id}', {
      params: { path: { id: '00000000-0000-4000-8000-000000000000' } },
    });
    expect(inexistente.response.status).toBe(404);
    expect((inexistente.error as { codigo?: string }).codigo).toBe('TENTATIVA_NAO_ENCONTRADA');
    nota('200 com a mesma tentativa; inexistente: 404 TENTATIVA_NAO_ENCONTRADA');
  });

  it('S8. prova inexistente ou em rascunho no início: 400 VALIDACAO_FALHOU com campos[provaId] (D193, não 404)', async () => {
    for (const provaId of ['00000000-0000-4000-8000-000000000000', semente.rascunhoId]) {
      const erro = await iniciarTentativa(aluno.api, provaId).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ErroDaApi);
      const e = erro as ErroDaApi;
      expect(e.status).toBe(400);
      expect(e.codigo).toBe('VALIDACAO_FALHOU');
      expect(e.campos.map((c) => c.campo)).toEqual(['provaId']);
    }
    nota(
      '400 VALIDACAO_FALHOU em campos[provaId] para a prova inexistente e para o rascunho (a mesma resposta)',
    );
  });

  it('S9. o ADMIN leva 403 em /tentativas (D192): por isso a tela do não-aluno nem chama a API', async () => {
    const entrada = await bruto('/api/v1/auth/signin', {
      email: process.env.ADMIN_EMAIL,
      senha: process.env.ADMIN_SENHA,
    });
    expect(entrada.status).toBe(200);
    const { accessToken } = (await entrada.json()) as { accessToken: string };
    const resposta = await bruto('/api/v1/tentativas', { provaId: semente.provaId }, accessToken);
    expect(resposta.status).toBe(403);
    nota('ADMIN: 403 em POST /tentativas');
  });

  it('S10. troca de conta (D245): o aluno B entra no mesmo navegador e a aba do A perde a sessão sem usar o refresh do B', async () => {
    const abaA = novaAba('banco-troca');
    const abaB = novaAba('banco-troca'); // mesmo banco e mesmo canal: duas abas do mesmo navegador
    const contaA = await novoAluno(abaA);
    const motivosA: string[] = [];
    abaA.gerente.aoEncerrar((m) => motivosA.push(m));

    const contaB = await novoAluno(abaB);
    expect(contaB.usuario.id).not.toBe(contaA.usuario.id);

    await vi.waitFor(() => expect(motivosA).toEqual(['outra-conta']));
    expect(abaA.gerente.temAccess()).toBe(false);
    const registro = await abaB.armazenamento.lerSessao();
    expect(registro?.contaId).toBe(contaB.usuario.id); // o registro do B continua intacto
    // Se o evento não tivesse chegado, a renovação da aba A também não enviaria o refresh do B: o registro não muda.
    expect(await abaA.gerente.renovar()).toBe('perdida');
    expect((await abaB.armazenamento.lerSessao())?.refreshToken).toBe(registro?.refreshToken);
    // e a aba do B segue funcionando com a conta dela
    expect((await abaB.gerente.carregarUsuario()).id).toBe(contaB.usuario.id);
    nota(
      'A perdeu a sessão (aviso "outra-conta"); o registro do B não mudou; B segue logado com o próprio id',
    );
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Fatia 4b: responder (a camada de envio e o mapeador REAIS, com o IndexedDB em memória e a API de verdade).
// NÃO usa o finalizar da tela (é a 4d): o cliente direto chama o finalizar UMA vez, só para provar o 409 de encerrada.
// ---------------------------------------------------------------------------------------------------------------------

const CHAVES_RESPOSTA_DO_PUT = ['alternativa', 'questaoId', 'tempoGastoMs'];
const LETRAS_ENVIADAS = ['A', 'B', 'C', 'D', null] as const;

/** Espera (com limite) a fila deixar a questão no estado pedido. */
function aguardarEstado(fila: FilaDeRespostas, questaoId: string, estado: string) {
  return new Promise<void>((resolver, rejeitar) => {
    const limite = setTimeout(() => {
      parar();
      rejeitar(
        new Error(
          `a questão não chegou a "${estado}" (está em "${fila.estadoDe(questaoId).estado}")`,
        ),
      );
    }, 8000);
    const parar = fila.ouvir(() => {
      if (fila.estadoDe(questaoId).estado === estado) {
        clearTimeout(limite);
        parar();
        resolver();
      }
    });
    if (fila.estadoDe(questaoId).estado === estado) {
      clearTimeout(limite);
      parar();
      resolver();
    }
  });
}

/** Guarda o corpo bruto de todo PUT que sair pelo fetch, para conferir as chaves EXATAS do que foi enviado. */
function gravarCorposDePut() {
  const original = globalThis.fetch;
  const corpos: string[] = [];
  globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
    if (entrada instanceof Request && entrada.method === 'PUT')
      corpos.push(await entrada.clone().text());
    return original(entrada, init);
  };
  return {
    corpos,
    parar: () => {
      globalThis.fetch = original;
    },
  };
}

describe('API real: responder com a camada de envio da 4b (fatia 4b)', () => {
  const abaDoAluno = novaAba('banco-responder');
  let semente: Semente;
  let contaId = '';
  let tentativaId = '';
  let questoes: string[] = [];

  function novaFila(aba: ReturnType<typeof novaAba>) {
    return criarFilaEmMemoria({
      contaId,
      tentativaId,
      contaAtual: aba.gerente.contaAtual,
      enviar: (questaoId, alternativa) =>
        enviarResposta(aba.api, tentativaId, questaoId, alternativa),
    });
  }

  it('R1. semente, aluno e tentativa iniciada; GET traz 5 questões e nenhuma resposta', async () => {
    semente = await obterSemente();
    const { usuario } = await novoAluno(abaDoAluno);
    contaId = usuario.id;
    const tentativa = await iniciarTentativa(abaDoAluno.api, semente.provaId);
    tentativaId = tentativa.id;
    const lida = await buscarTentativa(abaDoAluno.api, tentativaId);
    questoes = [...lida.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
    expect(questoes).toHaveLength(semente.quantidadeDeQuestoes);
    expect(lida.respostas).toEqual([]);
    nota('201 e GET: 5 questões, respostas[] vazio');
  });

  it('R2. responder as 5 questões pela fila (A, B, C, D e uma em branco): todas chegam a "salva" e o corpo do PUT tem SÓ a alternativa', async () => {
    const gravador = gravarCorposDePut();
    try {
      const fila = novaFila(abaDoAluno);
      LETRAS_ENVIADAS.forEach((letra, n) => fila.registrar(questoes[n] as string, letra));
      for (const q of questoes) await aguardarEstado(fila, q, 'salva');

      expect(gravador.corpos).toHaveLength(5);
      for (const corpo of gravador.corpos) {
        expect(Object.keys(JSON.parse(corpo) as object)).toEqual(['alternativa']); // sem tempoGastoMs (Q10)
      }
      expect(
        gravador.corpos
          .map((c) => (JSON.parse(c) as { alternativa: string | null }).alternativa)
          .sort(),
      ).toEqual(['A', 'B', 'C', 'D', null].sort((a, b) => String(a).localeCompare(String(b))));
      expect(fila.pendentes()).toEqual([]);
      fila.descarregar();
      nota(
        '5 PUT pela fila; todas "salva"; corpo = {"alternativa"} e nada mais (sem tempoGastoMs)',
      );
    } finally {
      gravador.parar();
    }
  });

  it('R3. a resposta do PUT tem só as chaves do tipo gerado (sem gabarito, explicação nem "correta"); repetir é idempotente', async () => {
    const primeira = await enviarResposta(abaDoAluno.api, tentativaId, questoes[0] as string, 'A');
    const repetida = await enviarResposta(abaDoAluno.api, tentativaId, questoes[0] as string, 'A');

    for (const resposta of [primeira, repetida]) {
      expect(
        destoa(resposta as unknown as Record<string, unknown>, CHAVES_RESPOSTA_DO_PUT, {
          alternativa: (v) => v === 'A',
          questaoId: (v) => v === questoes[0],
          tempoGastoMs: (v) => v === null, // nunca enviamos o tempo
        }),
      ).toEqual([]);
      expect(JSON.stringify(resposta)).not.toMatch(/gabarito|explicacao|correta/i);
    }
    expect(repetida).toEqual(primeira);
    expect(resultadoDoEnvio(primeira)).toEqual({ tipo: 'salva' });
    nota('200 com as 3 chaves do tipo; repetir devolve o MESMO (idempotente); nada de gabarito');
  });

  it('R4. letra inválida: 400 (mapeador: rejeitada); questão inexistente: 404 QUESTAO_NAO_ENCONTRADA; tentativa inexistente: 404 TENTATIVA_NAO_ENCONTRADA', async () => {
    const invalida = await enviarResposta(
      abaDoAluno.api,
      tentativaId,
      questoes[0] as string,
      'Z',
    ).catch((e: unknown) => e);
    expect(invalida).toBeInstanceOf(ErroDaApi);
    expect((invalida as ErroDaApi).status).toBe(400);
    expect(resultadoDoEnvio(invalida)).toMatchObject({ tipo: 'rejeitada' });

    const semQuestao = await enviarResposta(
      abaDoAluno.api,
      tentativaId,
      '00000000-0000-4000-8000-000000000000',
      'A',
    ).catch((e: unknown) => e);
    expect((semQuestao as ErroDaApi).status).toBe(404);
    expect((semQuestao as ErroDaApi).codigo).toBe('QUESTAO_NAO_ENCONTRADA');
    expect(resultadoDoEnvio(semQuestao)).toEqual({ tipo: 'questaoDesconhecida' });

    const semTentativa = await enviarResposta(
      abaDoAluno.api,
      '00000000-0000-4000-8000-000000000000',
      questoes[0] as string,
      'A',
    ).catch((e: unknown) => e);
    expect((semTentativa as ErroDaApi).status).toBe(404);
    expect((semTentativa as ErroDaApi).codigo).toBe('TENTATIVA_NAO_ENCONTRADA');
    expect(resultadoDoEnvio(semTentativa)).toEqual({ tipo: 'tentativaDesconhecida' });
    nota(
      '400 (letra Z) -> rejeitada; 404 QUESTAO_NAO_ENCONTRADA; 404 TENTATIVA_NAO_ENCONTRADA: o mapeador acertou os três',
    );
  });

  it('R5. a restauração: o GET devolve em respostas[] o que foi enviado, e a fila nova restaura sem enviar nada', async () => {
    const lida = await buscarTentativa(abaDoAluno.api, tentativaId);

    expect(lida.respostas).toHaveLength(5);
    const porQuestao = new Map(lida.respostas.map((r) => [r.questaoId, r]));
    LETRAS_ENVIADAS.forEach((letra, n) => {
      expect(porQuestao.get(questoes[n] as string)?.alternativa).toBe(letra);
    });
    for (const resposta of lida.respostas) {
      expect(
        destoa(resposta as unknown as Record<string, unknown>, CHAVES_RESPOSTA_DO_PUT, {}),
      ).toEqual([]);
      expect(resposta.tempoGastoMs).toBeNull();
    }
    const gravador = gravarCorposDePut();
    try {
      const fila = novaFila(abaDoAluno);
      fila.restaurar(
        lida.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
      );
      LETRAS_ENVIADAS.forEach((letra, n) => {
        expect(fila.estadoDe(questoes[n] as string)).toMatchObject({
          estado: 'salva',
          escolha: letra,
        });
      });
      expect(gravador.corpos).toHaveLength(0);
      expect(fila.temEscolhaLocal()).toBe(false);
      fila.descarregar();
    } finally {
      gravador.parar();
    }
    nota(
      'respostas[] = A, B, C, D, em branco; tempoGastoMs nulo em todas; a restauração não envia nada',
    );
  });

  it('R6. coalescência: duas escolhas seguidas na MESMA questão; vale a última e o servidor termina com ela', async () => {
    const gravador = gravarCorposDePut();
    try {
      const fila = novaFila(abaDoAluno);
      const q = questoes[1] as string;

      fila.registrar(q, 'C');
      fila.registrar(q, 'E');
      await aguardarEstado(fila, q, 'salva');

      expect(fila.estadoDe(q)).toMatchObject({ estado: 'salva', escolha: 'E' });
      const enviados = gravador.corpos.map(
        (c) => (JSON.parse(c) as { alternativa: string }).alternativa,
      );
      expect(enviados).toEqual(['C', 'E']); // uma requisição em voo por vez: a segunda sai depois da primeira
      const lida = await buscarTentativa(abaDoAluno.api, tentativaId);
      expect(lida.respostas.find((r) => r.questaoId === q)?.alternativa).toBe('E');
      fila.descarregar();
      nota('C e depois E na mesma questão: saíram em ordem, uma por vez, e o servidor ficou com E');
    } finally {
      gravador.parar();
    }
  });

  it('R7. troca de conta no meio da prova: depois de o aluno B entrar, a fila da aba do A NÃO envia mais nada', async () => {
    const abaA = novaAba('banco-troca-prova');
    const contaA = await novoAluno(abaA);
    const tentativaDeA = await iniciarTentativa(abaA.api, semente.provaId);
    const ids = [...tentativaDeA.questoes]
      .sort((a, b) => a.ordem - b.ordem)
      .map((q) => q.questaoId);
    const fila = criarFilaEmMemoria({
      contaId: contaA.usuario.id,
      tentativaId: tentativaDeA.id,
      contaAtual: abaA.gerente.contaAtual,
      enviar: (q, a) => enviarResposta(abaA.api, tentativaDeA.id, q, a),
    });
    const motivosA: string[] = [];
    abaA.gerente.aoEncerrar((m) => motivosA.push(m));
    fila.registrar(ids[0] as string, 'A');
    await aguardarEstado(fila, ids[0] as string, 'salva');

    const abaB = novaAba('banco-troca-prova'); // mesmo banco e canal: duas abas do mesmo navegador
    await novoAluno(abaB);
    await vi.waitFor(() => expect(motivosA).toEqual(['outra-conta']));
    const gravador = gravarCorposDePut();
    try {
      fila.registrar(ids[1] as string, 'B'); // o aluno A ainda toca na tela velha

      await new Promise((resolver) => setTimeout(resolver, 300));
      expect(gravador.corpos).toHaveLength(0); // nada saiu com a sessão do B
      expect(fila.pendentes()).toEqual([]);
    } finally {
      gravador.parar();
    }
    const doA = await buscarTentativa(abaB.api, tentativaDeA.id).catch((e: unknown) => e);
    expect((doA as ErroDaApi).status).toBe(404); // e o B nem enxerga a tentativa do A (D195)
    nota('depois da troca, nenhum PUT saiu; o B recebe 404 na tentativa do A');
  });

  it('R8. 409 TENTATIVA_ENCERRADA com motivo real: o finalizar vem do cliente direto (SÓ para provar o 409; a tela não finaliza)', async () => {
    const abaB = novaAba('banco-encerrada');
    const contaB = await novoAluno(abaB);
    const tentativa = await iniciarTentativa(abaB.api, semente.provaId);
    const ids = [...tentativa.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
    const encerrada = await abaB.api.POST('/api/v1/tentativas/{id}/finalizar', {
      params: { path: { id: tentativa.id } },
    });
    expect(encerrada.response.status).toBe(200);
    const fila = criarFilaEmMemoria({
      contaId: contaB.usuario.id,
      tentativaId: tentativa.id,
      contaAtual: abaB.gerente.contaAtual,
      enviar: (q, a) => enviarResposta(abaB.api, tentativa.id, q, a),
    });

    fila.registrar(ids[0] as string, 'A');
    await aguardarEstado(fila, ids[0] as string, 'naoContada');

    expect(fila.encerramento()).toEqual({ motivo: 'FINALIZADA' });
    expect(fila.estadoDe(ids[0] as string)).toMatchObject({ motivoDoEncerramento: 'FINALIZADA' });
    const direto = await enviarResposta(abaB.api, tentativa.id, ids[1] as string, 'B').catch(
      (e: unknown) => e,
    );
    expect((direto as ErroDaApi).status).toBe(409);
    expect((direto as ErroDaApi).codigo).toBe('TENTATIVA_ENCERRADA');
    expect((direto as ErroDaApi).detalhes.motivo).toBe('FINALIZADA');
    nota(
      '409 TENTATIVA_ENCERRADA com detalhes.motivo FINALIZADA; a fila travou e marcou "não contada"',
    );
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Fatia 4c: o relógio, o contador e o fim do tempo, com os módulos REAIS (relógio, amostras no middleware, fila, sequência do
// 0:00 e finalizador) contra a API real e a PROVA CURTA da semente (1 minuto, 3 questões). Seis alunos em paralelo, ~65 s de espera.
// O cliente direto chama o finalizar só nos passos que OBSERVAM o servidor (R4); a tela só o chama pelo 0:00.
// ---------------------------------------------------------------------------------------------------------------------

const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));
const dormirAte = (instante: number) => dormir(Math.max(0, instante - Date.now()));

/** Relógio local com um DESVIO que o roteiro pode mudar (o aparelho com o relógio errado). */
function relogioComDesvio() {
  const desvio = { ms: 0 };
  const relogio = criarRelogioDoServidor({
    relogio: { mono: () => performance.now() + desvio.ms, parede: () => Date.now() + desvio.ms },
  });
  return { relogio, desvio };
}

interface Trafego {
  metodo: string;
  caminho: string;
  corpoEnviado: string;
  corpoRecebido: string;
  status: number;
}

/** Guarda o corpo de TODA requisição e resposta das rotas de tentativa (para conferir tempoGastoMs e gabarito no tráfego real). */
function gravarTrafego() {
  const original = globalThis.fetch;
  const trafego: Trafego[] = [];
  globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const pedido = entrada instanceof Request ? entrada : null;
    const caminho = pedido ? new URL(pedido.url).pathname : '';
    const enviado = pedido && /tentativas/.test(caminho) ? await pedido.clone().text() : '';
    const resposta = await original(entrada, init);
    if (pedido && /tentativas/.test(caminho)) {
      trafego.push({
        metodo: pedido.method,
        caminho,
        corpoEnviado: enviado,
        corpoRecebido: await resposta.clone().text(),
        status: resposta.status,
      });
    }
    return resposta;
  };
  return {
    trafego,
    parar: () => {
      globalThis.fetch = original;
    },
  };
}

async function prepararNaProvaCurta(banco: string, relogio?: RelogioDoServidor) {
  const aba = novaAba(banco, relogio);
  const { usuario } = await novoAluno(aba);
  const tentativa = await iniciarTentativa(aba.api, (await obterSemente()).provaCurtaId);
  const ids = [...tentativa.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
  return {
    aba,
    contaId: usuario.id,
    tentativaId: tentativa.id,
    prazoMs: Date.parse(tentativa.prazoEm),
    iniciouEm: Date.now(),
    ids,
  };
}

type Preparada = Awaited<ReturnType<typeof prepararNaProvaCurta>>;

function montarFim(p: Preparada, relogio: RelogioDoServidor) {
  const fila = criarFilaEmMemoria({
    contaId: p.contaId,
    tentativaId: p.tentativaId,
    contaAtual: p.aba.gerente.contaAtual,
    enviar: (q, a) => enviarResposta(p.aba.api, p.tentativaId, q, a),
  });
  const terminou: (string | null)[] = [];
  const fim = criarFimDoTempo({
    relogio,
    fila,
    conferir: (sinal) => conferirTentativa(p.aba.api, relogio, p.tentativaId, sinal),
    finalizador: criarFinalizador({
      contaId: p.contaId,
      contaAtual: p.aba.gerente.contaAtual,
      enviar: () => enviarFinalizar(p.aba.api, p.tentativaId),
    }),
    aoTerminar: (motivo) => {
      terminou.push(motivo);
      fila.encerrar(motivo);
    },
  });
  return { fila, fim, terminou };
}

/** Espera o contador chegar ao 0:00 (segundos exibidos = 0), conferindo a cada 250 ms, como o tique da tela. */
async function esperarOZero(relogio: RelogioDoServidor, prazoMs: number) {
  for (;;) {
    const restante = relogio.restanteMinimoMs(prazoMs);
    if (restante !== null && Math.floor(Math.max(0, restante) / 1000) === 0) return;
    await dormir(250);
  }
}

describe('API real: o relógio e o fim do tempo com a prova curta (fatia 4c)', () => {
  it('R1 a R7. seis alunos em paralelo: folga do relógio, relógio adiantado, 0:00 natural, expiração (PUT, finalizar e GET primeiro)', async () => {
    const gravador = gravarTrafego();
    try {
      const { relogio: relogioAdiantado, desvio } = relogioComDesvio();
      const [a1, a2, a3, a4, a5, a6] = await Promise.all([
        prepararNaProvaCurta('banco-4c-1'),
        prepararNaProvaCurta('banco-4c-2', relogioAdiantado),
        prepararNaProvaCurta('banco-4c-3'),
        prepararNaProvaCurta('banco-4c-4'),
        prepararNaProvaCurta('banco-4c-5'),
        prepararNaProvaCurta('banco-4c-6'),
      ]);
      const duracaoMs = a1.prazoMs - a1.iniciouEm;
      expect(duracaoMs).toBeGreaterThan(55_000); // a prova curta tem 1 minuto
      expect(duracaoMs).toBeLessThan(61_000);

      // R1: a estimativa do contador nunca excede o restante verdadeiro (o servidor e o teste usam o MESMO relógio da máquina).
      async function folgaDoRelogio() {
        const folgas: number[] = [];
        for (const depois of [0, 500, 1500, 3000, 6000, 12_000, 20_000, 35_000]) {
          await dormirAte(a1.iniciouEm + depois);
          await buscarTentativa(a1.aba.api, a1.tentativaId); // uma amostra nova, pelo middleware
          const verdadeiro = a1.prazoMs - Date.now();
          const estimado = a1.aba.gerente.relogio.restanteMinimoMs(a1.prazoMs) as number;
          folgas.push(verdadeiro - estimado);
        }
        return folgas;
      }

      // R2: o relógio do aparelho passa a andar 10 s ADIANTADO; no 0:00 local o servidor ainda tem ~10 s => ressincroniza.
      async function relogioAdiantadoDe10s() {
        const { fila, fim, terminou } = montarFim(a2, relogioAdiantado);
        await dormirAte(a2.iniciouEm + 20_000);
        desvio.ms += 10_000; // o aparelho "pula" 10 s para a frente
        await esperarOZero(relogioAdiantado, a2.prazoMs);
        const antes = Date.now();
        await fim.iniciar();
        const aposResync = {
          fase: fim.estado().fase,
          ajustes: fim.estado().ajustes,
          travada: fila.travada(),
          restanteDoContadorMs: relogioAdiantado.restanteMinimoMs(a2.prazoMs) as number,
          verdadeiroMs: a2.prazoMs - Date.now(),
          statusNoServidor: (await buscarTentativa(a2.aba.api, a2.tentativaId)).status,
          quandoMs: antes - a2.iniciouEm,
        };
        await esperarOZero(relogioAdiantado, a2.prazoMs); // o novo 0:00 (agora com o relógio certo)
        await fim.iniciar();
        const final = (await buscarTentativa(a2.aba.api, a2.tentativaId)).status;
        return { aposResync, fase: fim.estado().fase, terminou, final };
      }

      // R3: o 0:00 natural: confere, trava, envia o pendente e finaliza; o GET mostra FINALIZADA.
      async function zeroNatural() {
        const relogio = a3.aba.gerente.relogio;
        const { fila, fim, terminou } = montarFim(a3, relogio);
        await dormirAte(a3.iniciouEm + 30_000);
        fila.registrar(a3.ids[0] as string, 'B');
        await aguardarEstado(fila, a3.ids[0] as string, 'salva');
        await esperarOZero(relogio, a3.prazoMs);
        await fim.iniciar();
        const lida = await buscarTentativa(a3.aba.api, a3.tentativaId);
        return {
          fase: fim.estado().fase,
          terminou,
          status: lida.status,
          respostas: lida.respostas.length,
          travada: fila.travada(),
        };
      }

      // R4 e R5: deixar EXPIRAR. a4: o PUT é o primeiro a tocar (409 e "não contada") e depois o finalizar; a5: o finalizar é o
      // PRIMEIRO a tocar; a6: o GET é o primeiro a tocar.
      const tolerancia = 3000;
      const depoisDoPrazo = Math.max(a4.prazoMs, a5.prazoMs, a6.prazoMs) + tolerancia + 2500;
      async function expirarComPut() {
        const { fila } = montarFim(a4, a4.aba.gerente.relogio);
        await dormirAte(depoisDoPrazo);
        fila.registrar(a4.ids[0] as string, 'C');
        await aguardarEstado(fila, a4.ids[0] as string, 'naoContada');
        const depois = await a4.aba.api.POST('/api/v1/tentativas/{id}/finalizar', {
          params: { path: { id: a4.tentativaId } },
        });
        return {
          motivo: fila.encerramento()?.motivo,
          estadoDaQuestao: fila.estadoDe(a4.ids[0] as string).estado,
          finalizar: depois.response.status,
          statusDoFinalizar: depois.data?.status,
        };
      }
      async function expirarComFinalizar() {
        await dormirAte(depoisDoPrazo);
        const r = await a5.aba.api.POST('/api/v1/tentativas/{id}/finalizar', {
          params: { path: { id: a5.tentativaId } },
        });
        const lida = await buscarTentativa(a5.aba.api, a5.tentativaId);
        return {
          http: r.response.status,
          status: r.data?.status,
          nota: r.data?.nota,
          statusDoGet: lida.status,
        };
      }
      async function expirarComGet() {
        await dormirAte(depoisDoPrazo);
        const lida = await buscarTentativa(a6.aba.api, a6.tentativaId);
        return { status: lida.status, tempoRestante: lida.tempoRestanteSegundos };
      }

      const [folgas, adiantado, natural, comPut, comFinalizar, comGet] = await Promise.all([
        folgaDoRelogio(),
        relogioAdiantadoDe10s(),
        zeroNatural(),
        expirarComPut(),
        expirarComFinalizar(),
        expirarComGet(),
      ]);

      // R1
      const piorExcesso = Math.min(...folgas); // negativo = a estimativa passou do verdadeiro
      const maiorFolga = Math.max(...folgas);
      expect(piorExcesso).toBeGreaterThanOrEqual(-5); // nunca mostra mais tempo (5 ms de tolerância do relógio da máquina)
      expect(maiorFolga).toBeLessThan(3500); // e erra por pouco para menos (1 s do Date + a latência local)
      nota(
        `R1: ${folgas.length} medidas; folga (verdadeiro - estimado) entre ${Math.round(piorExcesso)} ms e ${Math.round(maiorFolga)} ms: a estimativa NUNCA passou do verdadeiro`,
      );

      // R2
      expect(adiantado.aposResync.ajustes).toBe(1);
      expect(adiantado.aposResync.fase).toBe('contando');
      expect(adiantado.aposResync.travada).toBe(false);
      expect(adiantado.aposResync.statusNoServidor).toBe('EM_ANDAMENTO'); // nada foi finalizado
      expect(adiantado.aposResync.restanteDoContadorMs).toBeGreaterThan(5000);
      expect(adiantado.aposResync.restanteDoContadorMs).toBeLessThanOrEqual(
        adiantado.aposResync.verdadeiroMs + 5,
      );
      expect(adiantado.fase).toBe('terminou');
      expect(adiantado.terminou).toEqual(['FINALIZADA']);
      expect(adiantado.final).toBe('FINALIZADA');
      nota(
        `R2: relógio adiantado 10 s: no 0:00 local (aos ${Math.round(adiantado.aposResync.quandoMs / 1000)} s) o GET mostrou ~${Math.round(adiantado.aposResync.verdadeiroMs / 1000)} s de verdade; ressincronizou (contador ~${Math.round(adiantado.aposResync.restanteDoContadorMs / 1000)} s, nunca acima do verdadeiro), NÃO finalizou nem travou; no novo 0:00 finalizou (FINALIZADA)`,
      );

      // R3
      expect(natural.fase).toBe('terminou');
      expect(natural.terminou).toEqual(['FINALIZADA']);
      expect(natural.status).toBe('FINALIZADA');
      expect(natural.respostas).toBe(1);
      expect(natural.travada).toBe(true);
      nota(
        'R3: 0:00 natural: conferiu o GET, travou, enviou o pendente e finalizou UMA vez; o GET mostra FINALIZADA com a resposta salva',
      );

      // R4 e R5
      expect(comPut.estadoDaQuestao).toBe('naoContada');
      expect(comPut.motivo).toBe('EXPIRADA');
      nota(
        `R5: PUT depois do prazo + tolerância: 409 TENTATIVA_ENCERRADA (motivo ${comPut.motivo}); a questão ficou "não contada". O finalizar logo depois: HTTP ${comPut.finalizar} com status ${comPut.statusDoFinalizar}`,
      );
      expect(comPut.finalizar).toBe(200);
      nota(
        `R4: finalizar como PRIMEIRO toque depois do prazo: HTTP ${comFinalizar.http} com status ${comFinalizar.status} (sem 409; nota ${comFinalizar.nota} só do que foi salvo); o GET seguinte mostra ${comFinalizar.statusDoGet}`,
      );
      nota(
        `R4: GET como PRIMEIRO toque depois do prazo: status ${comGet.status} (tempoRestanteSegundos ${comGet.tempoRestante}): o próprio GET expira a tentativa`,
      );
      expect(['EXPIRADA', 'FINALIZADA']).toContain(comFinalizar.status);
      expect(comGet.status).toBe('EXPIRADA');
      expect(comGet.tempoRestante).toBeNull();
      expect(comFinalizar.http).toBe(200);

      // R6: nenhum corpo carrega tempoGastoMs (PUT só com a alternativa; finalizar sem corpo)
      const puts = gravador.trafego.filter((x) => x.metodo === 'PUT');
      const finalizacoes = gravador.trafego.filter((x) => x.caminho.endsWith('/finalizar'));
      expect(puts.length).toBeGreaterThanOrEqual(2);
      for (const x of puts)
        expect(Object.keys(JSON.parse(x.corpoEnviado) as object)).toEqual(['alternativa']);
      for (const x of finalizacoes) expect(x.corpoEnviado).toBe('');
      expect(JSON.stringify(gravador.trafego.map((x) => x.corpoEnviado))).not.toMatch(
        /tempoGastoMs/i,
      );
      nota(
        `R6: ${puts.length} PUT (corpo só com "alternativa") e ${finalizacoes.length} finalizar (sem corpo); nenhum tempoGastoMs no tráfego`,
      );

      // R7: nenhuma resposta das rotas de tentativa traz gabarito, explicação nem "correta"
      for (const x of gravador.trafego)
        expect(x.corpoRecebido, `${x.metodo} ${x.caminho}`).not.toMatch(
          /gabarito|explicacao|correta/i,
        );
      nota(
        `R7: ${gravador.trafego.length} respostas das rotas de tentativa conferidas: nenhuma traz gabarito, explicação nem "correta"`,
      );
    } finally {
      gravador.parar();
    }
  }, 150_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// Fatia 4d: o botão "Finalizar prova", a conferência com o servidor, a tela final e o relógio B, com os módulos REAIS.
// O esperado (acertos, erros, em branco) sai das respostas e do gabarito CONHECIDO da semente, nunca da rota /resultado.
// ---------------------------------------------------------------------------------------------------------------------

async function prepararNaProva(banco: string, provaId: string, relogio?: RelogioDoServidor) {
  const aba = novaAba(banco, relogio);
  const { usuario } = await novoAluno(aba);
  const tentativa = await iniciarTentativa(aba.api, provaId);
  const ids = [...tentativa.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
  return {
    aba,
    contaId: usuario.id,
    tentativaId: tentativa.id,
    prazoMs: Date.parse(tentativa.prazoEm),
    iniciouEm: Date.now(),
    ids,
  };
}

/** O que o servidor deve devolver: acertos, erros e em branco, pelas letras escolhidas (`undefined` = sem resposta) e o gabarito. */
function esperado(escolhas: readonly (string | null | undefined)[]) {
  let acertos = 0;
  let erros = 0;
  let emBranco = 0;
  escolhas.forEach((escolha, indice) => {
    if (escolha === undefined || escolha === null) emBranco += 1;
    else if (escolha === GABARITO_DA_SEMENTE[indice]) acertos += 1;
    else erros += 1;
  });
  return { nota: acertos, total: escolhas.length, acertos, erros, emBranco };
}

const CHAVES_DO_FINALIZAR = [
  'acertos',
  'emBranco',
  'erros',
  'finalizadaEm',
  'id',
  'nota',
  'status',
  'total',
];

function montarBotao(
  p: Preparada,
  relogio: RelogioDoServidor,
  enviar?: (questaoId: string, alternativa: string | null) => Promise<unknown>,
) {
  const fila = criarFilaEmMemoria({
    contaId: p.contaId,
    tentativaId: p.tentativaId,
    contaAtual: p.aba.gerente.contaAtual,
    enviar: enviar ?? ((q, a) => enviarResposta(p.aba.api, p.tentativaId, q, a)),
  });
  const terminou: (string | null)[] = [];
  const fim = criarFimDoTempo({
    relogio,
    fila,
    conferir: (sinal) => conferirTentativa(p.aba.api, relogio, p.tentativaId, sinal),
    finalizador: criarFinalizador({
      contaId: p.contaId,
      contaAtual: p.aba.gerente.contaAtual,
      enviar: () => enviarFinalizar(p.aba.api, p.tentativaId),
    }),
    aoTerminar: (motivo) => {
      terminou.push(motivo);
      fila.encerrar(motivo);
    },
  });
  return { fila, fim, terminou };
}

/** A conferência da confirmação: GET real e comparação com o que a tela tem como salvo. */
async function conferirComoATela(p: Preparada, fila: FilaDeRespostas) {
  const { tentativa } = await conferirTentativa(
    p.aba.api,
    p.aba.gerente.relogio,
    p.tentativaId,
    AbortSignal.timeout(2000),
  );
  return compararComOServidor(
    fila,
    p.ids,
    tentativa.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
  );
}

describe('API real: finalizar pelo botão, conferência, tela final e relógio B (fatia 4d)', () => {
  it('R1 a R6. caminho do botão (FINALIZADA e EXPIRADA), outra aba, GET de encerrada, relógio sem Date e corpos', async () => {
    const gravador = gravarTrafego();
    try {
      const semente = await obterSemente();

      // R1: prova principal (30 min): responde algumas, deixa outras em branco, confere, confirma, finaliza.
      const p1 = await prepararNaProva('banco-4d-1', semente.provaId);
      const b1 = montarBotao(p1, p1.aba.gerente.relogio);
      const escolhas1 = ['B', 'A', 'A', null, undefined] as const; // 1 certa, 1 errada, 1 certa, 1 em branco, 1 sem resposta
      for (const [i, escolha] of escolhas1.entries()) {
        if (escolha === undefined) continue;
        b1.fila.registrar(p1.ids[i] as string, escolha);
        await aguardarEstado(b1.fila, p1.ids[i] as string, 'salva');
      }
      const diferenciasR1 = await conferirComoATela(p1, b1.fila);
      expect(diferenciasR1).toEqual([]); // tela e servidor concordam
      await b1.fim.finalizarAgora();
      const estadoR1 = b1.fim.estado();
      expect(estadoR1.fase).toBe('terminou');
      expect(estadoR1.origem).toBe('aluno');
      expect(estadoR1.resultado?.motivo).toBe('FINALIZADA');
      expect(estadoR1.resultado?.nota).toEqual(esperado(escolhas1));
      const finalizar1 = gravador.trafego.find(
        (x) => x.caminho.endsWith('/finalizar') && x.caminho.includes(p1.tentativaId),
      );
      const corpoReal1 = JSON.parse(finalizar1?.corpoRecebido ?? '{}') as Record<string, unknown>;
      expect(Object.keys(corpoReal1).sort()).toEqual(CHAVES_DO_FINALIZAR); // o corpo real tem EXATAMENTE as chaves do tipo gerado
      expect(estadoR1.resultado?.nota).toEqual({
        nota: corpoReal1.nota,
        total: corpoReal1.total,
        acertos: corpoReal1.acertos,
        erros: corpoReal1.erros,
        emBranco: corpoReal1.emBranco,
      });
      nota(
        `R1: botão -> conferência sem diferença -> travar -> enviar -> finalizar = 200 FINALIZADA; nota ${estadoR1.resultado?.nota?.nota}, total ${estadoR1.resultado?.nota?.total}, acertos ${estadoR1.resultado?.nota?.acertos}, erros ${estadoR1.resultado?.nota?.erros}, em branco ${estadoR1.resultado?.nota?.emBranco} (esperado pelo gabarito conhecido da semente: igual)`,
      );

      // R4: o GET da tentativa já encerrada (a mesma de R1): quais campos o esquema real traz.
      const lida = (await buscarTentativa(p1.aba.api, p1.tentativaId)) as unknown as Record<
        string,
        unknown
      >;
      const chavesDoGet = Object.keys(lida).sort();
      expect(lida.status).toBe('FINALIZADA');
      expect(lida.nota).toBe(esperado(escolhas1).nota);
      for (const ausente of ['total', 'acertos', 'erros', 'emBranco'])
        expect(chavesDoGet).not.toContain(ausente);
      nota(
        `R4: GET de tentativa encerrada traz [${chavesDoGet.join(', ')}]: tem nota (${String(lida.nota)}) mas NÃO tem total, acertos, erros nem emBranco; a tela final da 2.5 NÃO se aplica (fica o aviso "já terminou")`,
      );

      // R2: "outra aba": uma resposta muda por trás da tela; a conferência acusa; "Ver o que está salvo" adota; a nota bate.
      const p2 = await prepararNaProva('banco-4d-2', semente.provaId);
      const b2 = montarBotao(p2, p2.aba.gerente.relogio);
      b2.fila.registrar(p2.ids[0] as string, 'B');
      await aguardarEstado(b2.fila, p2.ids[0] as string, 'salva');
      b2.fila.registrar(p2.ids[1] as string, 'C');
      await aguardarEstado(b2.fila, p2.ids[1] as string, 'salva');
      await enviarResposta(p2.aba.api, p2.tentativaId, p2.ids[0] as string, 'D'); // por trás da tela
      const diferencas2 = await conferirComoATela(p2, b2.fila);
      expect(diferencas2).toEqual([{ questaoId: p2.ids[0], doServidor: 'D', daTela: 'B' }]);
      expect(aindaAdotaveis(b2.fila, diferencas2)).toEqual(diferencas2);
      b2.fila.adotarDoServidor(
        diferencas2.map(({ questaoId, doServidor }) => ({ questaoId, alternativa: doServidor })),
      );
      expect(b2.fila.estadoDe(p2.ids[0] as string)).toMatchObject({
        estado: 'salva',
        escolha: 'D',
      });
      expect(await conferirComoATela(p2, b2.fila)).toEqual([]); // depois de adotar, tela e servidor concordam
      await b2.fim.finalizarAgora();
      const estadoR2 = b2.fim.estado();
      expect(estadoR2.resultado?.nota).toEqual(
        esperado(['D', 'C', undefined, undefined, undefined]),
      ); // Q1 'D' (errada: certa é B), Q2 'C' (certa)
      expect(estadoR2.resultado?.nota).toMatchObject({ acertos: 1, erros: 1, emBranco: 3 });
      nota(
        `R2: outra aba mudou a questão 1 (B -> D) por PUT; a conferência acusou a diferença, "Ver o que está salvo" adotou o do servidor e o finalizar devolveu acertos ${estadoR2.resultado?.nota?.acertos}, erros ${estadoR2.resultado?.nota?.erros}, em branco ${estadoR2.resultado?.nota?.emBranco} (bate com o servidor)`,
      );

      // R3: EXPIRADA pelo caminho do botão (prova curta de 1 min): o prazo passa; um PUT atrasado vira "não contada".
      const p3 = await prepararNaProva('banco-4d-3', semente.provaCurtaId);
      let soltar: () => void = () => undefined;
      const portao = new Promise<void>((resolver) => {
        soltar = resolver;
      });
      const b3 = montarBotao(p3, p3.aba.gerente.relogio, async (q, a) => {
        if (q === p3.ids[1]) await portao; // a questão 2 só sai DEPOIS do finalizar (a resposta que "demorou")
        return enviarResposta(p3.aba.api, p3.tentativaId, q, a);
      });
      b3.fila.registrar(p3.ids[0] as string, 'B');
      await aguardarEstado(b3.fila, p3.ids[0] as string, 'salva');
      b3.fila.registrar(p3.ids[1] as string, 'C'); // fica em envio, retida
      await dormirAte(p3.prazoMs + 3500); // passa o prazo e a tolerância de 3 s do servidor
      await b3.fim.finalizarAgora();
      const estadoR3 = b3.fim.estado();
      expect(estadoR3.fase).toBe('terminou');
      expect(estadoR3.resultado?.motivo).toBe('EXPIRADA');
      expect(estadoR3.resultado?.nota).toEqual({
        nota: 1,
        total: 3,
        acertos: 1,
        erros: 0,
        emBranco: 2,
      });
      soltar(); // o PUT atrasado sai agora: o servidor recusa (409 EXPIRADA) e a fila o marca "não contada"
      await aguardarEstado(b3.fila, p3.ids[1] as string, 'naoContada');
      const aposR3 = await buscarTentativa(p3.aba.api, p3.tentativaId);
      expect(aposR3.status).toBe('EXPIRADA');
      expect(aposR3.respostas.map((r) => r.questaoId)).toEqual([p3.ids[0]]); // só a da questão 1 foi salva
      nota(
        `R3: finalizar depois do prazo + 3 s pelo botão = 200 status EXPIRADA, nota ${estadoR3.resultado?.nota?.nota} de ${estadoR3.resultado?.nota?.total} (só o que foi salvo); o PUT atrasado da questão 2 virou "não contada" e o servidor guardou só 1 resposta`,
      );

      // R5: relógio B: sem o cabeçalho Date nas respostas, o contador (só com tempoRestanteSegundos) nunca passa do verdadeiro.
      const comDate = globalThis.fetch;
      globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
        const resposta = await comDate(entrada, init);
        const cabecalhos = new Headers(resposta.headers);
        cabecalhos.delete('Date');
        return new Response(await resposta.arrayBuffer(), {
          status: resposta.status,
          statusText: resposta.statusText,
          headers: cabecalhos,
        });
      };
      try {
        const { relogio: relogioB } = relogioComDesvio();
        const aba5 = novaAba('banco-4d-5', relogioB);
        await novoAluno(aba5);
        const t5 = await iniciarTentativa(aba5.api, semente.provaId); // o POST traz tempoRestanteSegundos
        const prazo5 = Date.parse(t5.prazoEm);
        const inicio5 = Date.now();
        await dormir(80);
        const folgas: number[] = [];
        for (const depois of [100, 600, 1700, 3200, 6500]) {
          await dormirAte(inicio5 + depois);
          await buscarTentativa(aba5.api, t5.id);
          await dormir(80); // o corpo é lido de uma cópia, de forma assíncrona
          const verdadeiro = prazo5 - Date.now();
          const estimado = relogioB.restanteMinimoMs(prazo5, t5.id) as number;
          expect(estimado, 'o relógio B tem de ter uma amostra mesmo sem Date').not.toBeNull();
          expect(estimado).toBeLessThanOrEqual(verdadeiro + 1); // NUNCA mostra mais do que o verdadeiro
          folgas.push(verdadeiro - estimado);
        }
        expect(relogioB.amostras().every((a) => a.dataDoServidorMs === null)).toBe(true);
        expect(Math.max(...folgas)).toBeLessThan(2500);
        nota(
          `R5: sem Date em NENHUMA resposta, o relógio B ficou sempre abaixo do verdadeiro; folga observada ${Math.round(Math.min(...folgas))} a ${Math.round(Math.max(...folgas))} ms (o servidor arredonda para baixo, até 1000 ms, mais a latência)`,
        );
      } finally {
        globalThis.fetch = comDate;
      }

      // R6: corpos: PUT só com `alternativa`, finalizar sem corpo, nenhum tempoGastoMs, nada de gabarito/explicacao/correta.
      const puts = gravador.trafego.filter((x) => x.metodo === 'PUT');
      const finalizacoes = gravador.trafego.filter((x) => x.caminho.endsWith('/finalizar'));
      expect(puts.length).toBeGreaterThanOrEqual(5);
      expect(finalizacoes.length).toBeGreaterThanOrEqual(3);
      for (const x of puts)
        expect(Object.keys(JSON.parse(x.corpoEnviado) as object)).toEqual(['alternativa']);
      for (const x of finalizacoes) expect(x.corpoEnviado).toBe('');
      expect(JSON.stringify(gravador.trafego.map((x) => x.corpoEnviado))).not.toMatch(
        /tempoGastoMs/i,
      );
      for (const x of gravador.trafego)
        expect(x.corpoRecebido, `${x.metodo} ${x.caminho}`).not.toMatch(
          /gabarito|explicacao|correta/i,
        );
      expect(gravador.trafego.some((x) => /\/resultado$/.test(x.caminho))).toBe(false);
      nota(
        `R6: ${puts.length} PUT (corpo só com "alternativa"), ${finalizacoes.length} finalizar (sem corpo), nenhum tempoGastoMs; ${gravador.trafego.length} respostas das rotas de tentativa sem gabarito, explicação nem "correta"; nenhuma chamada a /resultado`,
      );
    } finally {
      gravador.parar();
    }
  }, 200_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// Fatia 5a: a fila PERSISTIDA em IndexedDB (fake-indexeddb) com os módulos REAIS contra a API real: recarregar com rede cortada,
// coalescência e idempotência, tentativa encerrada e o conteúdo dos objetos do banco.
// ---------------------------------------------------------------------------------------------------------------------

function novaAbaDaFila(nomeDoBanco: string) {
  const api = criarCliente(BASE);
  const banco = abrirBanco(nomeDoBanco);
  const armazenamento = criarArmazenamento(nomeDoBanco, banco);
  const armazenamentoDaFila = criarArmazenamentoDaFila(banco);
  const gerente = criarGerente({
    api,
    armazenamento,
    armazenamentoDaFila,
    bloqueio: criarBloqueio(undefined),
    canal: criarCanal(`canal-real-${nomeDoBanco}`),
  });
  api.use(gerente.middleware);
  return { api, banco, armazenamento, armazenamentoDaFila, gerente, nomeDoBanco };
}

/** Uma "página" da prova: a fila persistente real, com a rede que o roteiro corta e religa. */
function abrirPaginaDaFila(
  aba: ReturnType<typeof novaAbaDaFila>,
  contaId: string,
  tentativaId: string,
  prazoMs: number,
  rede: { cortada: boolean; puts: number },
) {
  return criarFilaPersistente({
    contaId,
    tentativaId,
    contaAtual: aba.gerente.contaAtual,
    enviar: (questaoId, alternativa) => {
      rede.puts += 1;
      if (rede.cortada) return Promise.reject(new TypeError('fetch failed'));
      return enviarResposta(aba.api, tentativaId, questaoId, alternativa);
    },
    armazenamento: aba.armazenamentoDaFila,
    prazoEm: () => prazoMs,
    agora: Date.now,
    tempos: TEMPOS_PADRAO,
  });
}

describe('API real: fila persistida em IndexedDB e retomada (fatia 5a)', () => {
  it('R1 a R4. recarregar com a rede cortada, coalescência, idempotência, tentativa encerrada e conteúdo do banco', async () => {
    const gravador = gravarTrafego();
    try {
      const semente = await obterSemente();

      // ---- prepara o R3 já: uma tentativa da prova curta (1 min) com uma resposta que ficou só no disco (rede cortada)
      const aba3 = novaAbaDaFila('banco-5a-3');
      const aluno3 = await novoAluno(aba3);
      const t3 = await iniciarTentativa(aba3.api, semente.provaCurtaId);
      const ids3 = [...t3.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
      const prazo3 = Date.parse(t3.prazoEm);
      const rede3 = { cortada: true, puts: 0 };
      const pagina3 = abrirPaginaDaFila(aba3, aluno3.usuario.id, t3.id, prazo3, rede3);
      await pagina3.carregarDoDisco();
      pagina3.registrar(ids3[0] as string, 'B');
      pagina3.gravarMarcas([ids3[1] as string]);
      await dormir(250); // o lote de 50 ms e o envio (que a rede cortada recusa)
      pagina3.gravarJa();
      await dormir(100);
      pagina3.descarregar(); // "recarregou": a memória se perde

      // ---- R1: rede cortada; várias escolhas; recarregar; religar
      const aba1 = novaAbaDaFila('banco-5a-1');
      const aluno1 = await novoAluno(aba1);
      const t1 = await iniciarTentativa(aba1.api, semente.provaId);
      const ids1 = [...t1.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
      const prazo1 = Date.parse(t1.prazoEm);
      const rede1 = { cortada: true, puts: 0 };
      const primeira = abrirPaginaDaFila(aba1, aluno1.usuario.id, t1.id, prazo1, rede1);
      await primeira.carregarDoDisco();
      for (const [indice, letra] of [
        [0, 'A'],
        [0, 'B'],
        [1, 'C'],
        [2, null],
        [0, 'D'], // várias escolhas na MESMA questão: uma entrada só, a última
      ] as const) {
        primeira.registrar(ids1[indice] as string, letra);
        await dormir(20);
      }
      await dormir(300);
      const noDisco = (
        await aba1.armazenamentoDaFila.carregar(aluno1.usuario.id, t1.id, Date.now())
      ).pendentes;
      expect(noDisco.map((r) => [r.questaoId, r.alternativa]).sort()).toEqual(
        [
          [ids1[0], 'D'],
          [ids1[1], 'C'],
          [ids1[2], null],
        ].sort(),
      ); // R2 (coalescência): UMA entrada por questão, a última escolha
      primeira.gravarJa();
      await dormir(100);
      primeira.descarregar(); // RECARREGAR: a memória se perde, o disco fica

      const rede1b = { cortada: true, puts: 0 };
      const segunda = abrirPaginaDaFila(aba1, aluno1.usuario.id, t1.id, prazo1, rede1b);
      await segunda.carregarDoDisco(); // ANTES do GET
      expect(segunda.estadoDe(ids1[0] as string)).toMatchObject({
        estado: 'pendente',
        escolha: 'D',
      });
      const doServidor = await buscarTentativa(aba1.api, t1.id); // o GET: o servidor não tem nada (a rede estava cortada)
      expect(doServidor.respostas).toHaveLength(0);
      segunda.restaurar(
        doServidor.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
      );
      rede1b.cortada = false; // a rede volta
      segunda.retomar();
      for (const id of ids1.slice(0, 3)) await aguardarEstado(segunda, id, 'salva');
      const salvas = await buscarTentativa(aba1.api, t1.id);
      const porQuestao = new Map(salvas.respostas.map((r) => [r.questaoId, r.alternativa]));
      expect(porQuestao.get(ids1[0] as string)).toBe('D'); // exatamente a ÚLTIMA escolha de cada questão
      expect(porQuestao.get(ids1[1] as string)).toBe('C');
      expect(porQuestao.get(ids1[2] as string)).toBeNull();
      expect(salvas.respostas).toHaveLength(3);
      expect(rede1b.puts).toBe(3); // um PUT por questão: a coalescência valeu também no envio
      await dormir(200);
      expect(
        (await aba1.armazenamentoDaFila.carregar(aluno1.usuario.id, t1.id, Date.now())).pendentes,
      ).toEqual([]);
      nota(
        `R1: rede cortada, 5 escolhas em 3 questões, "recarregou" e religou: o servidor tem exatamente a última escolha de cada uma (D, C, em branco) e o disco ficou vazio; R2 (coalescência): 1 entrada por questão no disco e ${rede1b.puts} PUT no envio`,
      );

      // ---- R2: idempotência: reenviar uma resposta já confirmada não muda nada
      await enviarResposta(aba1.api, t1.id, ids1[0] as string, 'D');
      const aposReenvio = await buscarTentativa(aba1.api, t1.id);
      expect(aposReenvio.respostas).toHaveLength(3);
      expect(aposReenvio.respostas.find((r) => r.questaoId === ids1[0])?.alternativa).toBe('D');
      nota(
        'R2: o PUT repetido de uma resposta já confirmada devolveu 200 e o servidor continua com as mesmas 3 respostas (idempotente)',
      );

      // ---- R3: espera o prazo da prova curta passar (+ a tolerância); "recarrega"; o GET mostra EXPIRADA
      await dormirAte(prazo3 + 3500);
      const rede3b = { cortada: false, puts: 0 };
      const recarregada = abrirPaginaDaFila(aba3, aluno3.usuario.id, t3.id, prazo3, rede3b);
      await recarregada.carregarDoDisco();
      expect(recarregada.carregadasDoDisco()).toBe(1); // a resposta B ainda está no disco (validade = prazo + 10 min)
      const lida3 = await buscarTentativa(aba3.api, t3.id);
      expect(lida3.status).toBe('EXPIRADA'); // o próprio GET expira a tentativa (primeiro toque depois do prazo)
      await recarregada.descartarEncerrada();
      recarregada.restaurar(
        lida3.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
      );
      recarregada.encerrar('EXPIRADA');
      recarregada.retomar();
      await dormir(300);
      expect(rede3b.puts).toBe(0); // nada foi reenviado
      expect(recarregada.descartadasNoCarregamento()).toBe(1);
      expect(await aba3.armazenamentoDaFila.carregar(aluno3.usuario.id, t3.id, Date.now())).toEqual(
        { pendentes: [], naoContadas: [], marcas: [] },
      );
      expect(lida3.respostas).toHaveLength(0);
      nota(
        'R3: tentativa da prova curta expirada: ao carregar, o GET mostrou EXPIRADA; a fila e as marcas dela foram descartadas do disco, 0 PUT reenviado, 1 resposta descartada contada para a 5c',
      );

      // ---- R4: o conteúdo do banco e os corpos
      const cru = await openDB('banco-5a-1');
      const marcasDoBanco = await cru.getAll('marcas');
      await aba1.armazenamentoDaFila.gravarLote([
        {
          tipo: 'gravarMarcas',
          registro: {
            contaId: aluno1.usuario.id,
            tentativaId: t1.id,
            questaoIds: [ids1[0] as string],
            atualizadoEm: Date.now(),
            validaAte: prazo1 + 600_000,
          },
        },
        {
          tipo: 'gravar',
          registro: {
            contaId: aluno1.usuario.id,
            tentativaId: t1.id,
            questaoId: ids1[3] as string,
            alternativa: 'E',
            sequencia: 1,
            estado: 'pendente',
            atualizadoEm: Date.now(),
            validaAte: prazo1 + 600_000,
          },
        },
      ]);
      const conteudo = JSON.stringify({
        fila: await cru.getAll('fila'),
        marcas: await cru.getAll('marcas'),
        chaves: [...(await cru.getAllKeys('fila')), ...(await cru.getAllKeys('marcas'))],
      });
      cru.close();
      expect(marcasDoBanco).toEqual([]); // R4: uma marca nunca é resposta
      expect(conteudo).not.toMatch(
        /token|bearer|@|senha|nome|gabarito|explicacao|correta|tempoGastoMs/i,
      );
      expect(conteudo).not.toContain(aluno1.email);
      const puts = gravador.trafego.filter((x) => x.metodo === 'PUT');
      expect(puts.length).toBeGreaterThanOrEqual(4);
      for (const x of puts)
        expect(Object.keys(JSON.parse(x.corpoEnviado) as object)).toEqual(['alternativa']);
      expect(JSON.stringify(gravador.trafego.map((x) => x.corpoEnviado))).not.toMatch(
        /tempoGastoMs/i,
      );
      for (const x of gravador.trafego)
        expect(x.corpoRecebido, `${x.metodo} ${x.caminho}`).not.toMatch(
          /gabarito|explicacao|correta/i,
        );
      nota(
        `R4: ${puts.length} PUT só com "alternativa" (nenhum tempoGastoMs); os objetos fila e marcas só têm ids públicos, letras, sequência e carimbos (sem token, e-mail, nome nem gabarito); nenhuma resposta das rotas de tentativa traz gabarito/explicação/"correta"`,
      );
    } finally {
      gravador.parar();
    }
  }, 180_000);
});
