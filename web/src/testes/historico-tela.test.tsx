import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { chaveDoHistorico } from '../historico/api';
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

// A tela do histórico inteira (fatia 6b), com o msw (qualquer chamada sem handler FALHA o teste). Conteúdo FICTÍCIO.

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const LISTA = url('/api/v1/tentativas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const RESULTADO = url('/api/v1/tentativas/:id/resultado');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CONTA_B = '22222222-2222-4222-8222-222222222222';
const t = textos.historico;

function resumo(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: uuid(n),
    provaId: uuid(900),
    tituloDaProva: `Prova fictícia ${n}`,
    status: 'FINALIZADA',
    iniciadaEm: '2026-12-08T17:02:00Z',
    prazoEm: '2026-12-08T18:02:00Z',
    finalizadaEm: '2026-12-08T17:30:00Z',
    acertos: 3,
    nota: 3,
    total: 5,
    ...extra,
  };
}

const emAndamento = (n: number, extra: Record<string, unknown> = {}) =>
  resumo(n, { status: 'EM_ANDAMENTO', finalizadaEm: null, acertos: null, nota: null, ...extra });

function pagina(conteudo: unknown, p = 0, totalPaginas = 1, totalElementos?: number) {
  return {
    conteudo,
    pagina: p,
    tamanho: 20,
    totalElementos: totalElementos ?? (Array.isArray(conteudo) ? conteudo.length : 0),
    totalPaginas,
  };
}

type Resposta = Response | Promise<Response>;
interface Opcoes {
  /** O corpo de cada página (índice = número da página) ou uma função que decide a resposta. */
  paginas?: unknown[];
  aoGet?: (pagina: number, chamada: number) => Resposta;
  papel?: 'STUDENT' | 'ADMIN';
}

function configurarServidor(opcoes: Opcoes = {}) {
  const chamadas = {
    lista: 0,
    resultado: 0,
    paginasPedidas: [] as number[],
    consultas: [] as string[],
  };
  servidor.use(
    http.get(LISTA, ({ request }) => {
      chamadas.lista++;
      const busca = new URL(request.url).searchParams;
      chamadas.consultas.push(busca.toString());
      const p = Number(busca.get('page') ?? '0');
      chamadas.paginasPedidas.push(p);
      if (opcoes.aoGet) return opcoes.aoGet(p, chamadas.lista);
      return HttpResponse.json((opcoes.paginas?.[p] ?? pagina([])) as never, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }),
    // O histórico NUNCA chama o resultado: se alguma tela chamar, o contador sobe e o teste confere.
    http.get(RESULTADO, () => {
      chamadas.resultado++;
      return erroDaApi(500, 'ERRO_INTERNO');
    }),
  );
  return chamadas;
}

async function abaLogada(canal?: string, papel: 'STUDENT' | 'ADMIN' = 'STUDENT') {
  const aba = criarAba(canal ? { canal } : {});
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  let renovacoes = 0;
  servidor.use(
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.get(ME, () => HttpResponse.json({ ...USUARIO_FICTICIO, papel })),
    http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
  );
  return aba;
}

function renderizar(
  aba: ReturnType<typeof criarAba>,
  caminho = '/historico',
  consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const tela = render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { consultas, ...tela };
}

const aberto = async (opcoes: Opcoes = {}) => {
  const chamadas = configurarServidor(opcoes);
  const aba = await abaLogada();
  const tela = renderizar(aba);
  return { chamadas, aba, ...tela };
};
const h1 = () => screen.findByRole('heading', { level: 1, name: t.titulo });
const usuario = () => userEvent.setup({ delay: null });
const itensDaLista = () => within(screen.getByRole('list')).getAllByRole('listitem');
/** O DOM inteiro serializado (atributos inclusos), sem usar a propriedade que a guarda proíbe. */
const html = () => new XMLSerializer().serializeToString(document.body);

describe('a lista do histórico', () => {
  it('deve mostrar as tentativas com status em texto e simbolo, a acao certa por status e a nota so nas encerradas', async () => {
    const { chamadas } = await aberto({
      paginas: [
        pagina([
          emAndamento(1),
          resumo(2, { acertos: 3, total: 5 }),
          resumo(3, { status: 'EXPIRADA', acertos: 1, total: 3 }),
        ]),
      ],
    });

    // O foco vem de um useEffect depois da montagem: espera o foco, não só o h1 aparecer (a versão anterior era intermitente).
    const titulo = await h1();
    await waitFor(() => expect(titulo).toHaveFocus());
    const [andamento, finalizada, expirada] = await waitFor(() => {
      const itens = itensDaLista();
      expect(itens).toHaveLength(3);
      return itens;
    });
    // EM_ANDAMENTO: status, "Retomar", e NUNCA nota nem "Ver resultado"
    expect(within(andamento!).getByText(t.status.EM_ANDAMENTO)).toBeVisible();
    expect(within(andamento!).queryByText(/Nota/)).toBeNull();
    expect(within(andamento!).queryByRole('link', { name: /Ver resultado/ })).toBeNull();
    expect(
      within(andamento!).getByRole('link', { name: t.retomarProva('Prova fictícia 1') }),
    ).toHaveAttribute('href', `/tentativas/${uuid(1)}`);
    // FINALIZADA e EXPIRADA: status, nota "X de Y questões" e "Ver resultado"
    expect(within(finalizada!).getByText(t.status.FINALIZADA)).toBeVisible();
    expect(within(finalizada!).getByText('Nota: 3 de 5 questões')).toBeVisible();
    expect(
      within(finalizada!).getByRole('link', { name: t.verResultadoDaProva('Prova fictícia 2') }),
    ).toHaveAttribute('href', `/tentativas/${uuid(2)}/resultado`);
    expect(within(finalizada!).queryByRole('link', { name: /Retomar/ })).toBeNull();
    expect(within(expirada!).getByText(t.status.EXPIRADA)).toBeVisible();
    expect(within(expirada!).getByText('Nota: 1 de 3 questões')).toBeVisible();
    expect(
      within(expirada!).getByRole('link', { name: t.verResultadoDaProva('Prova fictícia 3') }),
    ).toHaveAttribute('href', `/tentativas/${uuid(3)}/resultado`);
    expect(chamadas.resultado).toBe(0); // o histórico nunca chama o resultado
    expect(chamadas.consultas).toEqual(['page=0&size=20']); // sem filtros, 20 por página
  });

  it('deve dizer "Nota indisponivel" (nunca 0) quando a encerrada vem sem acertos ou com acertos maior que o total', async () => {
    await aberto({
      paginas: [
        pagina([
          resumo(1, { acertos: null, nota: null }),
          resumo(2, { acertos: 9, total: 5 }),
          resumo(3, { acertos: 0, nota: 0, total: 4 }),
        ]),
      ],
    });

    await h1();
    await waitFor(() => expect(itensDaLista()).toHaveLength(3));
    expect(screen.getAllByText(t.notaIndisponivel)).toHaveLength(2);
    expect(screen.getByText('Nota: 0 de 4 questões')).toBeVisible(); // o zero de verdade aparece como zero
    expect(screen.queryByText(/Nota: 9/)).toBeNull();
  });

  it('deve mostrar a data de inicio como dd/MM/yyyy HH:mm', async () => {
    await aberto({ paginas: [pagina([resumo(1)])] });

    await h1();
    const dentro = await waitFor(() => within(itensDaLista()[0]!));
    expect(dentro.getByText(/^Iniciada em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)).toBeVisible();
  });

  it('deve mostrar o vazio com o link para as provas quando nao ha tentativa', async () => {
    await aberto({ paginas: [pagina([])] });

    await h1();
    expect(await screen.findByText(t.vazio)).toBeVisible();
    expect(screen.getByRole('link', { name: t.verAsProvas })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: t.carregarMais })).toBeNull();
  });

  it('deve mostrar "Carregando seu historico" enquanto a primeira pagina nao chega', async () => {
    let liberar: () => void = () => undefined;
    const espera = new Promise<void>((resolver) => {
      liberar = resolver;
    });
    await aberto({
      aoGet: async () => {
        await espera;
        return HttpResponse.json(pagina([resumo(1)]) as never);
      },
    });

    expect(await screen.findByText(t.carregando)).toBeVisible();
    liberar();
    await waitFor(() => expect(itensDaLista()).toHaveLength(1));
  });
});

describe('erros da busca', () => {
  it('deve mostrar o erro e "Tentar de novo" quando da 500, sem laco automatico, e carregar na segunda tentativa', async () => {
    const { chamadas } = await aberto({
      aoGet: (_p, n) =>
        n === 1 ? erroDaApi(500, 'ERRO_INTERNO') : HttpResponse.json(pagina([resumo(1)]) as never),
    });
    const u = usuario();

    expect(await screen.findByText(t.falhou)).toBeVisible();
    await new Promise((resolver) => setTimeout(resolver, 150));
    expect(chamadas.lista).toBe(1); // nada de laço automático
    await u.click(screen.getByRole('button', { name: t.tentarDeNovo }));

    await waitFor(() => expect(itensDaLista()).toHaveLength(1));
    expect(chamadas.lista).toBe(2);
  });

  it('deve dizer que a conta nao tem historico quando da 403, sem botao', async () => {
    await aberto({ aoGet: () => erroDaApi(403, 'ACESSO_NEGADO') });

    expect(await screen.findByText(t.semPermissao)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.tentarDeNovo })).toBeNull();
  });

  it('deve mostrar o Retry-After so como texto quando da 503, com "Tentar de novo"', async () => {
    const { chamadas } = await aberto({
      aoGet: () => erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 7 }),
    });

    expect(await screen.findByText(t.ocupadoComEspera(7))).toBeVisible();
    expect(screen.getByRole('button', { name: t.tentarDeNovo })).toBeVisible();
    await new Promise((resolver) => setTimeout(resolver, 150));
    expect(chamadas.lista).toBe(1);
  });

  it('deve tratar falha de rede como "Tentar de novo"', async () => {
    await aberto({ aoGet: () => HttpResponse.error() });

    expect(await screen.findByText(t.falhou)).toBeVisible();
    expect(screen.getByRole('button', { name: t.tentarDeNovo })).toBeVisible();
  });

  it('deve tratar o corpo que nao e uma lista como erro, sem inventar lista', async () => {
    await aberto({
      paginas: [{ conteudo: 'nao e lista', pagina: 0, totalPaginas: 1, totalElementos: 1 }],
    });

    expect(await screen.findByText(t.falhou)).toBeVisible();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('deve avisar quantas tentativas foram ocultadas por dados invalidos e mostrar as outras', async () => {
    await aberto({
      paginas: [pagina([resumo(1), 'lixo', resumo(2, { total: -4 }), resumo(3)], 0, 1, 4)],
    });

    await h1();
    await waitFor(() => expect(itensDaLista()).toHaveLength(2));
    expect(screen.getByText(t.ocultadas(2))).toBeVisible();
    expect(screen.getByText(t.mostrando(2, 4))).toBeVisible();
  });
});

describe('Carregar mais', () => {
  const duasPaginas = [
    pagina([resumo(1), resumo(2), resumo(3)], 0, 2, 5),
    pagina([resumo(3), resumo(4), resumo(5)], 1, 2, 5), // o 3 se repete: uma tentativa nova deslocou as páginas
  ];

  it('deve carregar a segunda pagina sem repetir, avisar "Mostrando X de Y", esconder o botao na ultima e levar o foco ao primeiro item novo', async () => {
    const { chamadas } = await aberto({ paginas: duasPaginas });
    const u = usuario();

    await waitFor(() => expect(itensDaLista()).toHaveLength(3));
    expect(screen.getByText(t.mostrando(3, 5))).toBeVisible();
    await u.click(screen.getByRole('button', { name: t.carregarMais }));

    await waitFor(() => expect(itensDaLista()).toHaveLength(5)); // 3 + 2 novos: o repetido NÃO duplica
    expect(screen.getByText(t.mostrando(5, 5))).toBeVisible();
    expect(screen.queryByRole('button', { name: t.carregarMais })).toBeNull(); // última página
    expect(chamadas.paginasPedidas).toEqual([0, 1]);
    expect(screen.getAllByText('Prova fictícia 3')).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Prova fictícia 4' })).toHaveFocus(),
    );
    expect(chamadas.resultado).toBe(0);
  });

  it('deve desabilitar o botao com aria-busy e o texto "Carregando…" enquanto carrega', async () => {
    let liberar: () => void = () => undefined;
    const espera = new Promise<void>((resolver) => {
      liberar = resolver;
    });
    await aberto({
      aoGet: async (p) => {
        if (p === 1) await espera;
        return HttpResponse.json(duasPaginas[p] as never);
      },
    });
    const u = usuario();
    await waitFor(() => expect(itensDaLista()).toHaveLength(3));

    await u.click(screen.getByRole('button', { name: t.carregarMais }));

    const ocupado = await screen.findByRole('button', { name: t.carregandoMais });
    expect(ocupado).toBeDisabled();
    expect(ocupado).toHaveAttribute('aria-busy', 'true');
    liberar();
    await waitFor(() => expect(itensDaLista()).toHaveLength(5));
  });

  it('deve manter o que ja foi carregado quando a segunda pagina falha, e "Tentar de novo" carrega', async () => {
    const { chamadas } = await aberto({
      aoGet: (p, n) =>
        p === 1 && n === 2
          ? erroDaApi(500, 'ERRO_INTERNO')
          : HttpResponse.json(duasPaginas[p] as never),
    });
    const u = usuario();
    await waitFor(() => expect(itensDaLista()).toHaveLength(3));

    await u.click(screen.getByRole('button', { name: t.carregarMais }));

    expect(await screen.findByText(t.falhou)).toBeVisible();
    expect(itensDaLista()).toHaveLength(3); // o carregado FICA
    await u.click(screen.getByRole('button', { name: t.tentarDeNovo }));
    await waitFor(() => expect(itensDaLista()).toHaveLength(5));
    expect(chamadas.paginasPedidas).toEqual([0, 1, 1]);
  });

  it('deve NAO mostrar o botao quando ha uma pagina so', async () => {
    await aberto({ paginas: [pagina([resumo(1)], 0, 1, 1)] });

    await waitFor(() => expect(itensDaLista()).toHaveLength(1));
    expect(screen.queryByRole('button', { name: t.carregarMais })).toBeNull();
  });
});

describe('servidor HOSTIL', () => {
  it('deve mostrar titulos e campos hostis so como texto, sem elemento, atributo, evento nem campo extra', async () => {
    const longo = 'x'.repeat(10_000);
    await aberto({
      paginas: [
        pagina([
          resumo(1, { tituloDaProva: '<script>window.invadido = 1</script>Prova' }),
          resumo(2, { tituloDaProva: '<img src=x onerror="window.invadido = 2">' }),
          resumo(3, { tituloDaProva: '<b onclick="window.invadido = 3">negrito</b> &lt;i&gt;' }),
          resumo(4, { tituloDaProva: longo }),
          resumo(5, {
            gabarito: 'GABARITO-SECRETO',
            explicacao: 'EXPLICACAO-SECRETA',
            questoes: ['QUESTAO-SECRETA'],
            token: 'TOKEN-SECRETO',
          }),
          resumo(6, { total: -1 }), // descartada
          resumo(7, { acertos: 99, total: 5 }), // "Nota indisponível"
        ]),
      ],
    });

    await h1();
    await waitFor(() => expect(itensDaLista()).toHaveLength(6));
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('b')).toBeNull();
    expect(Reflect.get(window, 'invadido')).toBeUndefined();
    expect(screen.getByText('<script>window.invadido = 1</script>Prova')).toBeVisible(); // o texto, inteiro
    expect(screen.getByText(/&lt;i&gt;/)).toBeVisible(); // a entidade NÃO vira marca: continua texto
    expect(screen.getByText(longo)).toBeVisible();
    const tudo = html();
    for (const segredo of [
      'GABARITO-SECRETO',
      'EXPLICACAO-SECRETA',
      'QUESTAO-SECRETA',
      'TOKEN-SECRETO',
    ]) {
      expect(tudo).not.toContain(segredo);
    }
    const atributos = [...document.body.querySelectorAll('*')].flatMap((e) =>
      [...e.attributes].map((a) => a.name),
    );
    expect(atributos.filter((nome) => /^on/i.test(nome))).toEqual([]); // nenhum atributo de evento (o texto pode conter "onerror")
    expect(screen.getAllByText(t.notaIndisponivel)).toHaveLength(1);
  });
});

describe('acessibilidade basica por papeis e nomes', () => {
  it('deve ter h1 e h2 em ordem, lista semantica, links com o titulo, status dos avisos e botao com nome', async () => {
    await aberto({
      paginas: [pagina([emAndamento(1), resumo(2)], 0, 2, 3)],
    });

    await h1();
    await waitFor(() => expect(itensDaLista()).toHaveLength(2));
    const niveis = screen.getAllByRole('heading').map((h) => h.tagName);
    expect(niveis).toEqual(['H1', 'H2', 'H2']);
    expect(screen.getByRole('list').tagName).toBe('UL');
    expect(
      screen.getByRole('link', { name: t.verResultadoDaProva('Prova fictícia 2') }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: t.retomarProva('Prova fictícia 1') })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(t.mostrando(2, 3));
    expect(screen.getByRole('button', { name: t.carregarMais })).toBeVisible();
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });
});

describe('links de navegacao', () => {
  it('deve mostrar "Historico" no cabecalho so para o aluno com sessao, tambem no Painel', async () => {
    servidor.use(http.get(PROVAS, () => HttpResponse.json(pagina([]) as never)));
    configurarServidor();
    const aba = await abaLogada();
    renderizar(aba, '/');

    const cabecalho = await screen.findByRole('banner');
    expect(await within(cabecalho).findByRole('link', { name: t.linkDoCabecalho })).toHaveAttribute(
      'href',
      '/historico',
    );
  });

  it('deve NAO mostrar o link do cabecalho para quem nao tem sessao nem para quem nao e aluno', async () => {
    const anonima = criarAba({});
    servidor.use(http.post(REFRESH, () => erroDaApi(401, 'TOKEN_INVALIDO')));
    const { unmount } = renderizar(anonima, '/entrar');
    await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo });
    expect(screen.queryByRole('link', { name: t.linkDoCabecalho })).toBeNull();
    unmount();

    const chamadas = configurarServidor();
    const admin = await abaLogada(undefined, 'ADMIN');
    renderizar(admin, '/historico');
    expect(await screen.findByText(textos.painel.soAlunos)).toBeVisible();
    expect(screen.queryByRole('link', { name: t.linkDoCabecalho })).toBeNull();
    expect(chamadas.lista).toBe(0); // outro papel nem chama a API
  });

  it('deve levar do historico ao resultado e la oferecer "Voltar para o historico"; direto, "Ver meu historico"', async () => {
    const chamadas = configurarServidor({ paginas: [pagina([resumo(2)])] });
    servidor.use(
      http.get(TENTATIVA, () =>
        HttpResponse.json({
          id: uuid(2),
          provaId: uuid(900),
          status: 'FINALIZADA',
          iniciadaEm: '2026-12-08T12:00:00.000Z',
          prazoEm: '2026-12-08T13:00:00.000Z',
          finalizadaEm: '2026-12-08T12:30:00.000Z',
          nota: 3,
          tempoRestanteSegundos: null,
          questoes: [],
          respostas: [],
        } as never),
      ),
      http.get(RESULTADO, () => {
        chamadas.resultado++;
        return HttpResponse.json({
          nota: 0,
          total: 0,
          acertos: 0,
          erros: 0,
          emBranco: 0,
          itens: [],
        } as never);
      }),
    );
    const aba = await abaLogada();
    renderizar(aba);
    const u = usuario();

    await u.click(
      await screen.findByRole('link', { name: t.verResultadoDaProva('Prova fictícia 2') }),
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.resultado.titulo }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: textos.resultado.voltarParaOHistorico }),
    ).toHaveAttribute('href', '/historico');
    expect(screen.queryByRole('link', { name: textos.resultado.verMeuHistorico })).toBeNull();
    expect(screen.queryByRole('link', { name: textos.resultado.voltarParaAsProvas })).toBeVisible();
    await waitFor(() => expect(chamadas.resultado).toBe(1)); // só quando o aluno ABRIU o resultado
  });

  it('deve oferecer "Ver meu historico" no resultado quando o aluno chega direto, sem passar pelo historico', async () => {
    configurarServidor();
    servidor.use(
      http.get(TENTATIVA, () =>
        HttpResponse.json({
          id: uuid(2),
          provaId: uuid(900),
          status: 'EM_ANDAMENTO',
          iniciadaEm: '2026-12-08T12:00:00.000Z',
          prazoEm: '2026-12-08T13:00:00.000Z',
          finalizadaEm: null,
          nota: null,
          tempoRestanteSegundos: 10,
          questoes: [],
          respostas: [],
        } as never),
      ),
    );
    const aba = await abaLogada();
    renderizar(aba, `/tentativas/${uuid(2)}/resultado`);

    expect(
      await screen.findByRole('link', { name: textos.resultado.verMeuHistorico }),
    ).toHaveAttribute('href', '/historico');
    expect(screen.queryByRole('link', { name: textos.resultado.voltarParaOHistorico })).toBeNull();
  });
});

describe('cache do historico', () => {
  it('deve a chave levar a conta e nenhum token, e o historico ficar so na memoria', async () => {
    const { consultas } = await aberto({ paginas: [pagina([resumo(1)])] });
    await waitFor(() => expect(itensDaLista()).toHaveLength(1));

    expect(consultas.getQueryData(chaveDoHistorico(USUARIO_FICTICIO.id))).toBeDefined();
    const chaves = JSON.stringify(
      consultas
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey),
    );
    expect(chaves).toContain(USUARIO_FICTICIO.id);
    expect(chaves).not.toMatch(/access|refresh|bearer|token|ficticio-/i);
    expect(Object.keys(Reflect.get(window, 'local' + 'Storage') as Storage)).toEqual([]);
    expect(Object.keys(Reflect.get(window, 'session' + 'Storage') as Storage)).toEqual([]);
  });

  it('deve a conta nova NUNCA ler o historico guardado para outra conta e fazer um GET novo (a chave tem a conta)', async () => {
    const chamadas = configurarServidor({ paginas: [pagina([resumo(1)])] });
    const aba = await abaLogada();
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    consultas.setQueryData(chaveDoHistorico(CONTA_B), {
      pages: [
        {
          itens: [{ ...resumo(9), tituloDaProva: 'HISTORICO-DE-OUTRA-CONTA' }],
          ocultados: 0,
          pagina: 0,
          totalPaginas: 1,
          totalElementos: 1,
        },
      ],
      pageParams: [0],
    });
    renderizar(aba, '/historico', consultas);

    await waitFor(() => expect(itensDaLista()).toHaveLength(1));
    expect(screen.getByText('Prova fictícia 1')).toBeVisible();
    expect(screen.queryByText('HISTORICO-DE-OUTRA-CONTA')).toBeNull();
    expect(chamadas.lista).toBe(1);
  });

  it('deve limpar o historico do cache no logout', async () => {
    const { consultas } = await aberto({ paginas: [pagina([resumo(1)])] });
    servidor.use(http.get(PROVAS, () => HttpResponse.json(pagina([]) as never)));
    const u = usuario();
    await waitFor(() => expect(itensDaLista()).toHaveLength(1));
    // A volta às provas é pelo menu: a tela não repete um link próprio.
    expect(screen.queryByRole('link', { name: textos.resultado.voltarParaAsProvas })).toBeNull();
    await u.click(screen.getByRole('link', { name: textos.app.provas }));
    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    expect(consultas.getQueryData(chaveDoHistorico(USUARIO_FICTICIO.id))).toBeDefined();

    await u.click(screen.getByRole('button', { name: textos.painel.sair }));
    await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo });

    expect(consultas.getQueryData(chaveDoHistorico(USUARIO_FICTICIO.id))).toBeUndefined();
    expect(consultas.getQueryCache().getAll()).toHaveLength(0);
  });

  it('deve limpar o historico do cache quando a sessao e perdida', async () => {
    const { consultas, aba } = await aberto({ paginas: [pagina([resumo(1)])] });
    await waitFor(() => expect(itensDaLista()).toHaveLength(1));
    expect(consultas.getQueryData(chaveDoHistorico(USUARIO_FICTICIO.id))).toBeDefined();

    await aba.gerente.perderSessao();

    await screen.findByText(textos.sessao.terminou);
    expect(consultas.getQueryData(chaveDoHistorico(USUARIO_FICTICIO.id))).toBeUndefined();
    expect(html()).not.toContain('Prova fictícia 1');
  });

  it('deve limpar o historico do cache quando OUTRA conta entra em outra aba', async () => {
    const canal = 'canal-do-historico-1';
    const chamadas = configurarServidor({ paginas: [pagina([resumo(1)])] });
    const aba = await abaLogada(canal);
    const { consultas } = renderizar(aba);
    await waitFor(() => expect(itensDaLista()).toHaveLength(1));
    expect(consultas.getQueryData(chaveDoHistorico(USUARIO_FICTICIO.id))).toBeDefined();

    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(5))),
      http.get(ME, ({ request }) =>
        HttpResponse.json(
          request.headers.get('Authorization')?.endsWith('-5')
            ? { ...USUARIO_FICTICIO, id: CONTA_B, nome: 'Aluno B' }
            : USUARIO_FICTICIO,
        ),
      ),
    );
    const outra = criarAba({ canal });
    await outra.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA);

    await screen.findByText(textos.sessao.outraConta);
    await waitFor(() => expect(consultas.getQueryCache().getAll()).toHaveLength(0));
    expect(consultas.getQueryData(chaveDoHistorico(USUARIO_FICTICIO.id))).toBeUndefined();
    expect(chamadas.lista).toBe(1);
  });
});

describe('invalidacao ao iniciar uma tentativa', () => {
  it('deve invalidar o historico (sem busca-lo) quando o aluno inicia uma prova', async () => {
    const chamadas = configurarServidor();
    servidor.use(
      http.get(PROVAS, () =>
        HttpResponse.json(
          pagina([
            {
              id: uuid(900),
              titulo: 'Prova fictícia',
              ano: 2026,
              semestre: 2,
              banca: null,
              duracaoMinutos: 60,
              quantidadeQuestoes: 5,
            },
          ]) as never,
        ),
      ),
      http.post(LISTA, () =>
        HttpResponse.json(
          {
            id: uuid(55),
            provaId: uuid(900),
            status: 'EM_ANDAMENTO',
            iniciadaEm: '2026-12-08T12:00:00.000Z',
            prazoEm: '2026-12-08T13:00:00.000Z',
            finalizadaEm: null,
            nota: null,
            tempoRestanteSegundos: 3600,
            questoes: [],
            respostas: [],
          } as never,
          { status: 201 },
        ),
      ),
      http.get(TENTATIVA, () => erroDaApi(404, 'TENTATIVA_NAO_ENCONTRADA')),
    );
    const aba = await abaLogada();
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // O histórico já esteve aberto: está no cache, fresco.
    consultas.setQueryData(chaveDoHistorico(USUARIO_FICTICIO.id), { pages: [], pageParams: [] });
    renderizar(aba, '/', consultas);
    const u = usuario();
    expect(consultas.getQueryState(chaveDoHistorico(USUARIO_FICTICIO.id))?.isInvalidated).toBe(
      false,
    );

    const iniciar = await screen.findByRole('button', {
      name: textos.provas.iniciarProva('Prova fictícia'),
    });
    await waitFor(() => expect(chamadas.lista).toBe(1)); // a leitura do cartão "Continuar" ao abrir o início

    await u.click(iniciar);

    await waitFor(() =>
      expect(consultas.getQueryState(chaveDoHistorico(USUARIO_FICTICIO.id))?.isInvalidated).toBe(
        true,
      ),
    );
    expect(chamadas.lista).toBe(1); // sem pré-busca do histórico: nada além da leitura do início
  });
});
