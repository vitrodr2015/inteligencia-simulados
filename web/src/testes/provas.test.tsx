import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { chaveDasProvas } from '../provas/api';
import { textos } from '../textos';
import {
  criarAba,
  EMAIL_FICTICIO,
  erroDaApi,
  parDeTokens,
  SENHA_FICTICIA,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// Lista de provas, iniciar tentativa e o marcador /tentativas/:id (Sprint 4, fatia 3). Todo conteúdo é FICTÍCIO.

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const TENTATIVAS = url('/api/v1/tentativas');
const TENTATIVA = url('/api/v1/tentativas/:id');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function prova(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: uuid(n),
    titulo: `Prova fictícia ${n}`,
    banca: 'Banca Fictícia',
    ano: 2025,
    semestre: 1,
    duracaoMinutos: 90,
    quantidadeQuestoes: 5,
    fonteUrl: null,
    publicadaEm: '2026-12-01T12:00:00.000Z',
    ...extra,
  };
}

function pagina(provas: unknown[], numero = 0, totalPaginas = 1, total = provas.length) {
  return { conteudo: provas, pagina: numero, tamanho: 20, totalElementos: total, totalPaginas };
}

/** Uma questão da tentativa, como a API a devolve (sem gabarito): conteúdo FICTÍCIO. */
function questaoDaTentativa(n: number) {
  return {
    questaoId: uuid(100 + n),
    ordem: n,
    versao: 1,
    enunciado: `Enunciado fictício ${n}`,
    textoApoio: null,
    grupoApoio: null,
    imagemUrl: null,
    alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({ letra, texto: `Opção ${letra}` })),
  };
}

function tentativa(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: uuid(n),
    provaId: uuid(1),
    status: 'EM_ANDAMENTO',
    iniciadaEm: '2026-12-07T12:00:00.000Z',
    prazoEm: '2026-12-07T13:30:00.000Z',
    finalizadaEm: null,
    nota: null,
    tempoRestanteSegundos: 5400,
    questoes: [questaoDaTentativa(1), questaoDaTentativa(2)],
    respostas: [],
    ...extra,
  };
}

/** Uma aba com sessão guardada, restaurável pelo refresh. */
async function abaLogada(papel: 'STUDENT' | 'GUARDIAN' | 'ADMIN' = 'STUDENT') {
  const aba = criarAba();
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  const chamadas = { refresh: 0, provas: [] as string[], tentativas: 0 };
  servidor.use(
    http.post(REFRESH, () => {
      chamadas.refresh++;
      return HttpResponse.json(parDeTokens(chamadas.refresh + 1));
    }),
    http.get(ME, () => HttpResponse.json({ ...USUARIO_FICTICIO, papel })),
    http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
  );
  return { aba, chamadas };
}

function renderizar(caminho: string, aba: ReturnType<typeof criarAba>) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const resultado = render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...resultado, consultas };
}

const usuarioDigitando = () => userEvent.setup({ delay: null });
const botaoIniciar = (n: number) =>
  screen.getByRole('button', { name: textos.provas.iniciarProva(`Prova fictícia ${n}`) });

describe('lista de provas', () => {
  it('deve mostrar o carregamento e depois as provas com o que o DTO do aluno traz', async () => {
    const { aba } = await abaLogada();
    servidor.use(
      http.get(PROVAS, async () => {
        await delay(30);
        return HttpResponse.json(pagina([prova(1), prova(2)]));
      }),
    );
    renderizar('/', aba);

    expect(await screen.findByText(textos.provas.carregando)).toBeInTheDocument();
    const itens = await screen.findAllByRole('listitem');

    expect(itens).toHaveLength(2);
    const primeiro = itens[0] as HTMLElement;
    expect(
      within(primeiro).getByRole('heading', { level: 3, name: 'Prova fictícia 1' }),
    ).toBeVisible();
    expect(primeiro).toHaveTextContent('2025, 1º semestre');
    expect(primeiro).toHaveTextContent('Banca: Banca Fictícia');
    expect(primeiro).toHaveTextContent('5 questões');
    expect(primeiro).toHaveTextContent('90 minutos');
    expect(screen.getByText(textos.provas.total(2, 2))).toBeInTheDocument();
    expect(screen.queryByText(textos.provas.carregando)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: textos.provas.carregarMais }),
    ).not.toBeInTheDocument();
  });

  it('deve tratar os campos anuláveis (ano, semestre e banca nulos) sem escrever "null"', async () => {
    const { aba } = await abaLogada();
    servidor.use(
      http.get(PROVAS, () =>
        HttpResponse.json(
          pagina([
            prova(1, {
              ano: null,
              semestre: null,
              banca: null,
              quantidadeQuestoes: 1,
              duracaoMinutos: 1,
            }),
          ]),
        ),
      ),
    );
    renderizar('/', aba);

    const item = await screen.findByRole('listitem');
    expect(item).toHaveTextContent('1 questão · 1 minuto');
    expect(item).not.toHaveTextContent(/null|undefined|Banca/);
  });

  it('deve mostrar o estado vazio', async () => {
    const { aba } = await abaLogada();
    servidor.use(http.get(PROVAS, () => HttpResponse.json(pagina([]))));
    renderizar('/', aba);

    expect(await screen.findByText(textos.provas.vazio)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('deve mostrar o erro pelo código e permitir tentar de novo', async () => {
    const { aba } = await abaLogada();
    let chamadas = 0;
    servidor.use(
      http.get(PROVAS, () =>
        ++chamadas === 1 ? erroDaApi(500, 'ERRO_INTERNO') : HttpResponse.json(pagina([prova(1)])),
      ),
    );
    renderizar('/', aba);

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.erros.porCodigo.ERRO_INTERNO as string);
    expect(alerta).not.toHaveTextContent('mensagem do servidor');
    await usuarioDigitando().click(
      within(alerta).getByRole('button', { name: textos.provas.tentarDeNovo }),
    );

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' }),
    ).toBeVisible();
  });

  it('deve dizer quantos segundos esperar no 429 (Retry-After)', async () => {
    const { aba } = await abaLogada();
    servidor.use(http.get(PROVAS, () => erroDaApi(429, 'LIMITE_EXCEDIDO', { retryAfter: 12 })));
    renderizar('/', aba);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `${textos.erros.limite} ${textos.erros.esperar(12)}`,
    );
  });

  it('deve dizer que não há conexão quando a rede cai', async () => {
    const { aba } = await abaLogada();
    servidor.use(http.get(PROVAS, () => HttpResponse.error()));
    renderizar('/', aba);

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.erros.deRede);
  });

  it('deve ACRESCENTAR a próxima página ao carregar mais (sem substituir) e esconder o botão no fim', async () => {
    const { aba } = await abaLogada();
    const paginasPedidas: (string | null)[] = [];
    const parametros = new Set<string>();
    servidor.use(
      http.get(PROVAS, async ({ request }) => {
        const pedida = new URL(request.url).searchParams.get('page');
        paginasPedidas.push(pedida);
        for (const nome of new URL(request.url).searchParams.keys()) parametros.add(nome);
        if (pedida === '1') {
          await delay(30);
          return HttpResponse.json(pagina([prova(3)], 1, 2, 3));
        }
        return HttpResponse.json(pagina([prova(1), prova(2)], 0, 2, 3));
      }),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 2' });
    expect(screen.getByText(textos.provas.total(2, 3))).toBeInTheDocument();

    await usuarioDigitando().click(
      screen.getByRole('button', { name: textos.provas.carregarMais }),
    );

    expect(await screen.findByText(textos.provas.carregandoMais)).toBeInTheDocument();
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 3' });
    expect(screen.getAllByRole('listitem')).toHaveLength(3); // as duas primeiras continuam
    expect(screen.getByRole('heading', { level: 3, name: 'Prova fictícia 1' })).toBeVisible();
    expect(screen.getByText(textos.provas.total(3, 3))).toBeInTheDocument();
    expect([...parametros]).toEqual(['page']); // sem filtros (ano, semestre), sem size e sem sort nesta fatia (D246)
    expect(paginasPedidas).toEqual(['0', '1']); // só o page muda; o size e o sort ficam no padrão da API
    expect(
      screen.queryByRole('button', { name: textos.provas.carregarMais }),
    ).not.toBeInTheDocument();
  });

  it('deve manter a lista e mostrar o erro (com a espera) quando "carregar mais" falha, e permitir tentar de novo', async () => {
    const { aba } = await abaLogada();
    let falhar = true;
    servidor.use(
      http.get(PROVAS, ({ request }) => {
        if (new URL(request.url).searchParams.get('page') === '1') {
          return falhar
            ? erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 5 })
            : HttpResponse.json(pagina([prova(3)], 1, 2, 3));
        }
        return HttpResponse.json(pagina([prova(1), prova(2)], 0, 2, 3));
      }),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 2' });
    const usuario = usuarioDigitando();

    await usuario.click(screen.getByRole('button', { name: textos.provas.carregarMais }));

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.erros.esperar(5));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    falhar = false;
    await usuario.click(screen.getByRole('button', { name: textos.provas.tentarDeNovo }));
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 3' });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('deve renovar o access e repetir a chamada quando a lista recebe 401 (D242)', async () => {
    const { aba, chamadas } = await abaLogada();
    let pedidos = 0;
    servidor.use(
      http.get(PROVAS, () =>
        ++pedidos === 1 ? erroDaApi(401, 'NAO_AUTENTICADO') : HttpResponse.json(pagina([prova(1)])),
      ),
    );
    renderizar('/', aba);

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' }),
    ).toBeVisible();
    expect(pedidos).toBe(2);
    expect(chamadas.refresh).toBe(2); // a restauração e a renovação do 401
  });

  it('deve ir ao login com o aviso quando a lista recebe 401 e o refresh é recusado', async () => {
    const { aba } = await abaLogada();
    let refreshs = 0;
    servidor.use(
      http.post(REFRESH, () =>
        ++refreshs === 1 ? HttpResponse.json(parDeTokens(2)) : erroDaApi(401, 'TOKEN_INVALIDO'),
      ),
      http.get(PROVAS, () => erroDaApi(401, 'NAO_AUTENTICADO')),
    );
    renderizar('/', aba);

    expect(await screen.findByText(textos.sessao.terminou)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
  });
});

describe('iniciar a tentativa', () => {
  async function comUmaProva() {
    const resultado = await abaLogada();
    servidor.use(http.get(PROVAS, () => HttpResponse.json(pagina([prova(1)]))));
    return resultado;
  }

  it('deve mandar o provaId, guardar a resposta e ir à tela da prova, reconsultando a tentativa ao montar (201)', async () => {
    const { aba } = await comUmaProva();
    const corpos: unknown[] = [];
    let leituras = 0;
    servidor.use(
      http.post(TENTATIVAS, async ({ request }) => {
        corpos.push(await request.json());
        return HttpResponse.json(tentativa(7), { status: 201 });
      }),
      http.get(TENTATIVA, () => {
        leituras++;
        return HttpResponse.json(tentativa(7));
      }),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await usuarioDigitando().click(botaoIniciar(1));

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.tentativa.titulo }),
    ).toBeVisible();
    expect(corpos).toEqual([{ provaId: uuid(1) }]);
    // A tela abre na hora com a tentativa do POST (já no cache) e SEMPRE reconsulta o GET ao montar (D253).
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(1, 2),
      }),
    ).toBeVisible();
    expect(screen.getByText('Enunciado fictício 1')).toBeVisible();
    expect(document.querySelector('[data-espaco-do-contador]')).not.toBeNull(); // reservado para a 4c
    expect(screen.queryByText(textos.tentativa.encerrada)).not.toBeInTheDocument();
    await waitFor(() => expect(leituras).toBe(1));
  });

  it('deve enviar UMA só vez e desabilitar os botões enquanto envia (duplo clique)', async () => {
    const { aba } = await comUmaProva();
    let envios = 0;
    servidor.use(
      http.post(TENTATIVAS, async () => {
        envios++;
        await delay(60);
        return HttpResponse.json(tentativa(7), { status: 201 });
      }),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    const usuario = usuarioDigitando();
    await usuario.dblClick(botaoIniciar(1));

    expect(
      screen.getByRole('button', { name: textos.provas.iniciarProva('Prova fictícia 1') }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: textos.provas.iniciarProva('Prova fictícia 1') }),
    ).toHaveTextContent(textos.provas.iniciando);
    await screen.findByRole('heading', { level: 1, name: textos.tentativa.titulo });
    expect(envios).toBe(1);
  });

  it('deve oferecer "Retomar" no 409 TENTATIVA_EM_ANDAMENTO e levar à tentativa que já existe', async () => {
    const { aba } = await comUmaProva();
    servidor.use(
      http.post(TENTATIVAS, () =>
        HttpResponse.json(
          {
            dataHora: '2026-12-07T12:00:00Z',
            status: 409,
            erro: 'Conflict',
            codigo: 'TENTATIVA_EM_ANDAMENTO',
            mensagem: 'mensagem do servidor que a tela nunca mostra',
            detalhes: { tentativaId: uuid(9) },
          },
          { status: 409 },
        ),
      ),
      http.get(TENTATIVA, ({ params }) =>
        HttpResponse.json(tentativa(Number(String(params.id).slice(-1)))),
      ),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });
    const usuario = usuarioDigitando();

    await usuario.click(botaoIniciar(1));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.provas.emAndamento);
    expect(alerta).not.toHaveTextContent('mensagem do servidor');
    // Navegar é um link para o leitor de tela (e não um botão), apontando para a tentativa que já existe.
    const retomar = within(alerta).getByRole('link', { name: textos.provas.retomar });
    expect(retomar).toHaveAttribute('href', `/tentativas/${uuid(9)}`);
    expect(
      within(alerta).queryByRole('button', { name: textos.provas.retomar }),
    ).not.toBeInTheDocument();
    await usuario.click(retomar);

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(1, 2),
      }),
    ).toBeVisible();
  });

  it('deve mostrar o aviso do 409 sem o botão Retomar quando o tentativaId não veio como UUID', async () => {
    const { aba } = await comUmaProva();
    servidor.use(
      http.post(TENTATIVAS, () =>
        HttpResponse.json(
          {
            dataHora: 'x',
            status: 409,
            erro: 'Conflict',
            codigo: 'TENTATIVA_EM_ANDAMENTO',
            mensagem: 'x',
            detalhes: { tentativaId: '../../admin' },
          },
          { status: 409 },
        ),
      ),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await usuarioDigitando().click(botaoIniciar(1));

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.provas.emAndamento);
    expect(screen.queryByRole('link', { name: textos.provas.retomar })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: textos.provas.retomar })).not.toBeInTheDocument();
  });

  it('deve avisar e atualizar a lista quando a prova não existe mais ou não está publicada (400 em provaId, D193)', async () => {
    const { aba } = await comUmaProva();
    let listagens = 0;
    servidor.use(
      http.get(PROVAS, () => {
        listagens++;
        return HttpResponse.json(pagina([prova(1)]));
      }),
      http.post(TENTATIVAS, () =>
        erroDaApi(400, 'VALIDACAO_FALHOU', { campos: [{ campo: 'provaId', mensagem: 'x' }] }),
      ),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await usuarioDigitando().click(botaoIniciar(1));

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.provas.indisponivel);
    await waitFor(() => expect(listagens).toBe(2));
  });

  it('deve mostrar a mensagem de acesso negado por código (403 ENTITLEMENT_NEGADO)', async () => {
    const { aba } = await comUmaProva();
    servidor.use(http.post(TENTATIVAS, () => erroDaApi(403, 'ENTITLEMENT_NEGADO')));
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await usuarioDigitando().click(botaoIniciar(1));

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.provas.semAcesso);
  });

  it.each([
    [429, 'LIMITE_EXCEDIDO', 11, `${textos.erros.limite} ${textos.erros.esperar(11)}`],
    [503, 'RECURSO_OCUPADO', 5, `${textos.erros.ocupado} ${textos.erros.esperar(5)}`],
  ])('deve dizer quanto esperar no %i com Retry-After', async (status, codigo, espera, texto) => {
    const { aba } = await comUmaProva();
    servidor.use(http.post(TENTATIVAS, () => erroDaApi(status, codigo, { retryAfter: espera })));
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await usuarioDigitando().click(botaoIniciar(1));

    expect(await screen.findByRole('alert')).toHaveTextContent(texto);
    expect(botaoIniciar(1)).toBeEnabled(); // pode tentar de novo
  });

  it('deve dizer que não há conexão quando a rede cai ao iniciar, e liberar o botão', async () => {
    const { aba } = await comUmaProva();
    servidor.use(http.post(TENTATIVAS, () => HttpResponse.error()));
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await usuarioDigitando().click(botaoIniciar(1));

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.erros.deRede);
    expect(botaoIniciar(1)).toBeEnabled();
  });

  it('deve renovar o access e repetir o POST quando o início recebe 401 (o servidor não processou)', async () => {
    const { aba, chamadas } = await comUmaProva();
    let pedidos = 0;
    servidor.use(
      http.post(TENTATIVAS, () =>
        ++pedidos === 1
          ? erroDaApi(401, 'NAO_AUTENTICADO')
          : HttpResponse.json(tentativa(7), { status: 201 }),
      ),
    );
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await usuarioDigitando().click(botaoIniciar(1));

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(1, 2),
      }),
    ).toBeVisible();
    expect(pedidos).toBe(2);
    expect(chamadas.refresh).toBe(2);
  });
});

describe('papéis (D248)', () => {
  it.each(['ADMIN', 'GUARDIAN'] as const)(
    'deve mostrar só o aviso e o botão Sair para %s, sem chamar /provas nem /tentativas',
    async (papel) => {
      const { aba } = await abaLogada(papel);
      const chamadas: string[] = [];
      servidor.use(
        http.get(PROVAS, () => {
          chamadas.push('provas');
          return HttpResponse.json(pagina([prova(1)]));
        }),
        http.all(TENTATIVAS, () => {
          chamadas.push('tentativas');
          return HttpResponse.json({});
        }),
      );
      renderizar('/', aba);

      expect(await screen.findByText(textos.painel.soAlunos)).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: /Olá/ })).toBeVisible();
      expect(screen.getByRole('button', { name: textos.painel.sair })).toBeEnabled();
      expect(screen.queryByRole('heading', { name: textos.provas.titulo })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Iniciar/ })).not.toBeInTheDocument();
      await new Promise((resolver) => setTimeout(resolver, 50));
      expect(chamadas).toEqual([]);
    },
  );

  it('deve deixar o não-aluno sair', async () => {
    const { aba } = await abaLogada('GUARDIAN');
    renderizar('/', aba);
    await screen.findByText(textos.painel.soAlunos);

    await usuarioDigitando().click(screen.getByRole('button', { name: textos.painel.sair }));

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeVisible();
  });
});

describe('rotas protegidas e o marcador', () => {
  it('deve mandar o anônimo ao login e voltar ao marcador depois de entrar', async () => {
    const aba = criarAba();
    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(1))),
      http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
      http.get(TENTATIVA, () => HttpResponse.json(tentativa(7))),
    );
    renderizar(`/tentativas/${uuid(7)}`, aba);

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeVisible();
    const usuario = usuarioDigitando();
    await usuario.type(screen.getByLabelText(textos.entrar.email), EMAIL_FICTICIO);
    await usuario.type(screen.getByLabelText(textos.entrar.senha), SENHA_FICTICIA);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(1, 2),
      }),
    ).toBeVisible();
  });

  it('deve mostrar "não encontrada" no 404 TENTATIVA_NAO_ENCONTRADA e dar o caminho de volta', async () => {
    const { aba } = await abaLogada();
    servidor.use(http.get(TENTATIVA, () => erroDaApi(404, 'TENTATIVA_NAO_ENCONTRADA')));
    renderizar(`/tentativas/${uuid(7)}`, aba);

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.tentativa.naoEncontrada);
    expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
      'href',
      '/',
    );
    expect(
      screen.queryByRole('button', { name: textos.tentativa.tentarDeNovo }),
    ).not.toBeInTheDocument();
  });

  it('deve dizer quando a tentativa já terminou (por exemplo, expirada ao retomar)', async () => {
    const { aba } = await abaLogada();
    servidor.use(
      http.get(TENTATIVA, () =>
        HttpResponse.json(tentativa(7, { status: 'EXPIRADA', tempoRestanteSegundos: null })),
      ),
    );
    renderizar(`/tentativas/${uuid(7)}`, aba);

    expect(await screen.findByText(textos.tentativa.encerrada)).toBeInTheDocument();
  });

  it('deve mostrar erro com "tentar de novo" quando o servidor está ocupado, e carregar depois', async () => {
    const { aba } = await abaLogada();
    let pedidos = 0;
    servidor.use(
      http.get(TENTATIVA, () =>
        ++pedidos === 1
          ? erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 5 })
          : HttpResponse.json(tentativa(7)),
      ),
    );
    renderizar(`/tentativas/${uuid(7)}`, aba);

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.erros.esperar(5));
    await usuarioDigitando().click(
      within(alerta).getByRole('button', { name: textos.tentativa.tentarDeNovo }),
    );
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(1, 2),
      }),
    ).toBeVisible();
  });

  it('deve tratar um id que não é UUID como página não encontrada, sem chamar a API', async () => {
    const { aba } = await abaLogada();
    let leituras = 0;
    servidor.use(
      http.get(TENTATIVA, () => {
        leituras++;
        return HttpResponse.json(tentativa(7));
      }),
    );
    renderizar('/tentativas/nao-e-um-uuid', aba);

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.naoEncontrada.titulo }),
    ).toBeVisible();
    expect(leituras).toBe(0);
  });
});

describe('cache dos dados do usuário', () => {
  it('deve limpar a lista de provas e a tentativa no logout, e nenhuma chave de consulta leva token', async () => {
    const { aba } = await abaLogada();
    servidor.use(http.get(PROVAS, () => HttpResponse.json(pagina([prova(1)]))));
    const { consultas } = renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });
    expect(consultas.getQueryData(chaveDasProvas)).toBeDefined();
    const chaves = JSON.stringify(
      consultas
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey),
    );
    expect(chaves).not.toMatch(/access|refresh|bearer|token|ficticio-/i);

    await usuarioDigitando().click(screen.getByRole('button', { name: textos.painel.sair }));
    await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo });

    expect(consultas.getQueryData(chaveDasProvas)).toBeUndefined();
    expect(consultas.getQueryCache().getAll()).toHaveLength(0);
  });

  it('deve limpar a lista de provas quando a sessão é perdida', async () => {
    const { aba } = await abaLogada();
    servidor.use(http.get(PROVAS, () => HttpResponse.json(pagina([prova(1)]))));
    const { consultas } = renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    await aba.gerente.perderSessao();

    await screen.findByText(textos.sessao.terminou);
    expect(consultas.getQueryData(chaveDasProvas)).toBeUndefined();
  });
});

describe('acessibilidade básica da lista', () => {
  it('deve expor região, títulos, lista, botões com nome e região viva', async () => {
    const { aba } = await abaLogada();
    servidor.use(http.get(PROVAS, () => HttpResponse.json(pagina([prova(1), prova(2)], 0, 2, 4))));
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
    const regiao = screen.getByRole('region', { name: textos.provas.titulo });
    expect(
      within(regiao).getByRole('heading', { level: 2, name: textos.provas.titulo }),
    ).toBeVisible();
    expect(within(regiao).getByRole('list')).toBeInTheDocument();
    expect(within(regiao).getAllByRole('button', { name: /^Iniciar a prova / })).toHaveLength(2);
    expect(within(regiao).getByRole('button', { name: textos.provas.carregarMais })).toBeEnabled();
    expect(within(regiao).getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(document.title).toContain('Olá');
  });
});
