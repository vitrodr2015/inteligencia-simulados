import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { chaveDaTentativa } from '../provas/api';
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

// A tela da prova (fatia 4b): carregar a tentativa e responder, online. Conteúdo FICTÍCIO; msw com onUnhandledFrame "error".

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const RESPOSTA = url('/api/v1/tentativas/:id/respostas/:questaoId');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const Q1 = uuid(101);
const Q2 = uuid(102);
const MARCADORES = ['GAB-MARCADOR-77', 'EXPL-MARCADOR-77', 'COR-MARCADOR-77'];

function questao(n: number, extra: Record<string, unknown> = {}) {
  return {
    questaoId: uuid(100 + n),
    ordem: n,
    versao: 1,
    enunciado: `Enunciado fictício ${n}`,
    textoApoio: null,
    grupoApoio: null,
    imagemUrl: null,
    alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({ letra, texto: `Opção ${letra}` })),
    ...extra,
  };
}

function tentativa(extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    provaId: uuid(1),
    status: 'EM_ANDAMENTO',
    iniciadaEm: '2026-12-07T12:00:00.000Z',
    prazoEm: '2026-12-07T13:30:00.000Z',
    finalizadaEm: null,
    nota: null,
    tempoRestanteSegundos: 5400,
    questoes: [questao(1), questao(2)],
    respostas: [] as {
      questaoId: string;
      alternativa: string | null;
      tempoGastoMs: number | null;
    }[],
    ...extra,
  };
}

type Corpo = { alternativa: string | null } & Record<string, unknown>;
type RespostaDoPut = Response | Promise<Response>;

/** O servidor de mentira da tentativa: guarda o que recebeu e deixa o teste controlar a resposta de cada PUT. */
function criarServidor(
  inicial: { tentativa?: Record<string, unknown>; atrasoDoGet?: number } = {},
) {
  const estado = {
    gets: 0,
    puts: [] as { questaoId: string; corpo: Corpo }[],
    tentativa: inicial.tentativa ?? tentativa(),
    atrasoDoGet: inicial.atrasoDoGet ?? 0,
    falhaDoGet: null as (() => Response) | null,
    aoPut: null as ((numero: number, corpo: Corpo, questaoId: string) => RespostaDoPut) | null,
  };
  servidor.use(
    http.get(TENTATIVA, async () => {
      estado.gets++;
      if (estado.atrasoDoGet > 0) await delay(estado.atrasoDoGet);
      if (estado.falhaDoGet) return estado.falhaDoGet();
      return HttpResponse.json(estado.tentativa);
    }),
    http.put(RESPOSTA, async ({ request, params }) => {
      const corpo = (await request.json()) as Corpo;
      const questaoId = String(params.questaoId);
      estado.puts.push({ questaoId, corpo });
      if (estado.aoPut) return estado.aoPut(estado.puts.length, corpo, questaoId);
      return HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    }),
    http.get(PROVAS, () =>
      HttpResponse.json({
        conteudo: [],
        pagina: 0,
        tamanho: 20,
        totalElementos: 0,
        totalPaginas: 0,
      }),
    ),
  );
  return estado;
}

function criarPorta() {
  let abrir!: () => void;
  const promessa = new Promise<void>((resolver) => {
    abrir = resolver;
  });
  return { promessa, abrir };
}

async function abaLogada(canal?: string) {
  const aba = criarAba(canal ? { canal } : {});
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  const chamadas = { refresh: 0 };
  servidor.use(
    http.post(REFRESH, () => {
      chamadas.refresh++;
      return HttpResponse.json(parDeTokens(chamadas.refresh + 1));
    }),
    http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
    http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
  );
  return { aba, chamadas };
}

function renderizar(
  aba: ReturnType<typeof criarAba>,
  opcoes: { cache?: Record<string, unknown>; caminho?: string } = {},
) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (opcoes.cache) consultas.setQueryData(chaveDaTentativa(ID), opcoes.cache);
  const resultado = render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[opcoes.caminho ?? `/tentativas/${ID}`]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...resultado, consultas };
}

const digitando = () => userEvent.setup({ delay: null });
const titulo = (n: number, total = 2) =>
  screen.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(n, total) });
const radio = (letra: string) => screen.getByRole('radio', { name: new RegExp(`^${letra}\\) `) });
const estadoNaTela = () => screen.getAllByRole('status').map((e) => e.textContent ?? '');
const mapa = () => screen.getByRole('navigation', { name: textos.tentativa.mapaNome });
const itemDoMapa = (nome: string) => within(mapa()).getByRole('button', { name: nome });

describe('abrir a tela da prova e reconciliar com o servidor', () => {
  it('deve abrir na hora com a tentativa do cache e SEMPRE reconsultar o GET para restaurar as respostas do servidor', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor({
      atrasoDoGet: 120,
      tentativa: tentativa({
        respostas: [{ questaoId: Q2, alternativa: 'C', tempoGastoMs: null }],
      }),
    });
    renderizar(aba, { cache: tentativa() });

    // Abre com o que estava no cache (a resposta do POST), sem esperar o GET.
    expect(await titulo(1)).toBeVisible();
    expect(screen.getByText('Enunciado fictício 1')).toBeVisible();
    expect(itemDoMapa('Questão 2, sem resposta')).toBeInTheDocument();

    // O GET chega e restaura o que o servidor já confirmou.
    expect(
      await screen.findByRole('button', { name: 'Questão 2, respondida' }),
    ).toBeInTheDocument();
    expect(s.gets).toBe(1);
    expect(s.puts).toHaveLength(0); // restaurar nunca envia nada
  });

  it('deve restaurar a resposta confirmada na questão atual (rádio marcado e "Resposta salva")', async () => {
    const { aba } = await abaLogada();
    criarServidor({
      tentativa: tentativa({
        respostas: [{ questaoId: Q1, alternativa: 'B', tempoGastoMs: null }],
      }),
    });
    renderizar(aba);

    await titulo(1);

    await waitFor(() => expect(radio('B')).toBeChecked());
    expect(estadoNaTela()).toContain(textos.tentativa.estado.salva);
  });

  it('deve restaurar uma resposta confirmada "em branco"', async () => {
    const { aba } = await abaLogada();
    criarServidor({
      tentativa: tentativa({
        respostas: [{ questaoId: Q1, alternativa: null, tempoGastoMs: null }],
      }),
    });
    renderizar(aba);

    await titulo(1);

    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salvaEmBranco));
    expect(screen.getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true);
  });

  it('deve carregar sem cache (recarregar a página): mostra "carregando" e depois a prova', async () => {
    const { aba } = await abaLogada();
    criarServidor({ atrasoDoGet: 60 });
    renderizar(aba);

    // TROCADO NA 5a: antes de "carregando a prova" a tela mostra o mesmo texto enquanto lê a fila do disco (D271), em outro elemento.
    // O `findBy` seguido de `toBeInTheDocument` pegava o elemento antigo, já trocado: agora a espera e a afirmação são uma só.
    await waitFor(() => expect(screen.getByText(textos.tentativa.carregando)).toBeInTheDocument());
    expect(await titulo(1)).toBeVisible();
  });

  it('deve mostrar o erro por código com "Tentar de novo" quando o GET falha e não há cache', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.falhaDoGet = () => erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 4 });
    renderizar(aba);

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.erros.esperar(4));
    s.falhaDoGet = null;
    await digitando().click(
      within(alerta).getByRole('button', { name: textos.tentativa.tentarDeNovo }),
    );

    expect(await titulo(1)).toBeVisible();
  });

  it('deve manter a prova à mostra, com aviso, quando o GET falha mas há cache', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.falhaDoGet = () => erroDaApi(500, 'ERRO_INTERNO');
    renderizar(aba, { cache: tentativa() });

    expect(await titulo(1)).toBeVisible();
    expect(await screen.findByText(textos.tentativa.erroAoAtualizar)).toBeInTheDocument();
    expect(screen.getByText('Enunciado fictício 1')).toBeVisible();
  });

  it('deve mostrar "não encontramos esta tentativa" com link para a lista no 404', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.falhaDoGet = () => erroDaApi(404, 'TENTATIVA_NAO_ENCONTRADA');
    renderizar(aba);

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.tentativa.naoEncontrada);
    expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('deve tratar um id que não é UUID como página não encontrada, sem chamar a API', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    renderizar(aba, { caminho: '/tentativas/nao-e-uuid' });

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.naoEncontrada.titulo }),
    ).toBeVisible();
    expect(s.gets).toBe(0);
  });

  it.each(['FINALIZADA', 'EXPIRADA'])(
    'deve abrir uma tentativa %s com "já terminou" e link, sem enviar nada e sem alternativas habilitadas',
    async (status) => {
      const { aba } = await abaLogada();
      const s = criarServidor({
        tentativa: tentativa({
          status,
          tempoRestanteSegundos: null,
          respostas: [{ questaoId: Q1, alternativa: 'A', tempoGastoMs: null }],
        }),
      });
      renderizar(aba);

      expect(await screen.findByText(textos.tentativa.encerrada)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
        'href',
        '/',
      );
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      expect(s.puts).toHaveLength(0);
    },
  );

  it('deve avisar quando a tentativa não tem questões', async () => {
    const { aba } = await abaLogada();
    criarServidor({ tentativa: tentativa({ questoes: [] }) });
    renderizar(aba);

    expect(await screen.findByText(textos.tentativa.semQuestoes)).toBeInTheDocument();
  });

  it('deve pré-carregar a imagem SEM bloquear a questão (as alternativas seguem à mão)', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor({
      tentativa: tentativa({
        questoes: [questao(1, { imagemUrl: 'https://exemplo.invalid/figura.png' }), questao(2)],
      }),
    });
    renderizar(aba);

    await titulo(1);

    expect(screen.getByText(textos.questao.imagem.carregando)).toBeInTheDocument();
    await digitando().click(radio('A')); // o jsdom nunca carrega a imagem, e mesmo assim se responde
    await waitFor(() => expect(s.puts).toHaveLength(1));
  });
});

describe('responder', () => {
  it('deve enviar ao escolher, passar por "Enviando…" e só então "Resposta salva", com o corpo SÓ com a alternativa', async () => {
    const { aba } = await abaLogada();
    const porta = criarPorta();
    const s = criarServidor();
    s.aoPut = async (_n, corpo, questaoId) => {
      await porta.promessa;
      return HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    };
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('C'));

    await waitFor(() => expect(s.puts).toHaveLength(1));
    expect(estadoNaTela()).toContain(textos.tentativa.estado.enviando);
    expect(estadoNaTela()).not.toContain(textos.tentativa.estado.salva); // nunca "salva" sem o servidor confirmar
    expect(radio('C')).toBeChecked();
    porta.abrir();
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));
    expect(s.puts[0]?.questaoId).toBe(Q1);
    expect(Object.keys(s.puts[0]?.corpo ?? {})).toEqual(['alternativa']); // sem tempoGastoMs (Q10)
    expect(s.puts[0]?.corpo).toEqual({ alternativa: 'C' });
  });

  it('deve não oferecer o botão "Deixar em branco"', async () => {
    const { aba } = await abaLogada();
    criarServidor();
    renderizar(aba);
    await titulo(1);

    expect(screen.queryByRole('button', { name: /deixar em branco/i })).not.toBeInTheDocument();
  });

  it('deve manter a escolha MAIS NOVA quando ela muda durante o envio, e a resposta velha tardia NÃO a sobrescreve', async () => {
    const { aba } = await abaLogada();
    const portas = [criarPorta(), criarPorta()];
    const s = criarServidor();
    s.aoPut = async (n, corpo, questaoId) => {
      await portas[n - 1]?.promessa;
      return HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    };
    renderizar(aba);
    await titulo(1);
    const usuario = digitando();

    await usuario.click(radio('B')); // primeiro envio fica no ar
    await waitFor(() => expect(s.puts).toHaveLength(1));
    await usuario.click(radio('D')); // muda durante o envio
    expect(radio('D')).toBeChecked();
    expect(s.puts).toHaveLength(1); // uma requisição em voo por questão
    portas[0]?.abrir(); // a resposta velha (B) chega tarde
    await waitFor(() => expect(s.puts).toHaveLength(2));

    expect(radio('D')).toBeChecked(); // não voltou para B
    expect(estadoNaTela()).not.toContain(textos.tentativa.estado.salva); // D ainda não foi confirmada
    portas[1]?.abrir();
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));
    expect(radio('D')).toBeChecked();
    expect(s.puts.map((p) => p.corpo.alternativa)).toEqual(['B', 'D']);
  });

  it('deve NÃO sobrescrever uma escolha local pendente quando o GET volta com uma resposta mais velha', async () => {
    const { aba } = await abaLogada();
    const porta = criarPorta();
    const s = criarServidor({
      tentativa: tentativa({
        respostas: [{ questaoId: Q1, alternativa: 'A', tempoGastoMs: null }],
      }),
    });
    s.aoPut = async (_n, corpo, questaoId) => {
      await porta.promessa;
      return HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    };
    const { consultas } = renderizar(aba);
    await titulo(1);
    await waitFor(() => expect(radio('A')).toBeChecked()); // restaurada do servidor
    await digitando().click(radio('B'));
    await waitFor(() => expect(s.puts).toHaveLength(1));

    // O GET volta ainda com A na questão 1 (mais velha que a escolha local) e agora com uma resposta NOVA na 2: os dados mudam,
    // então a reconciliação roda de verdade (sem dado novo o React Query mantém a mesma referência e nada é reconciliado).
    s.tentativa = tentativa({
      respostas: [
        { questaoId: Q1, alternativa: 'A', tempoGastoMs: null },
        { questaoId: Q2, alternativa: 'C', tempoGastoMs: null },
      ],
    });
    await consultas.refetchQueries({ queryKey: chaveDaTentativa(ID) });

    await screen.findByRole('button', { name: 'Questão 2, respondida' }); // a reconciliação rodou e preencheu a questão 2
    expect(radio('B')).toBeChecked(); // a escolha local em envio nunca é sobrescrita pela questão 1 do servidor
    expect(estadoNaTela()).toContain(textos.tentativa.estado.enviando);
    porta.abrir();
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));
    expect(radio('B')).toBeChecked();
  });

  it('deve renovar o access e repetir o PUT (idempotente) quando recebe 401', async () => {
    const { aba, chamadas } = await abaLogada();
    const s = criarServidor();
    s.aoPut = (n, corpo, questaoId) =>
      n === 1
        ? erroDaApi(401, 'NAO_AUTENTICADO')
        : HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('E'));

    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));
    expect(s.puts).toHaveLength(2);
    expect(chamadas.refresh).toBe(2); // a restauração e a renovação do 401
  });
});

describe('erros do envio, tratados por codigo', () => {
  it('deve travar, reler e marcar como não contada quando o PUT volta 409 EXPIRADA', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () =>
      HttpResponse.json(
        {
          dataHora: '2026-12-07T12:00:00Z',
          status: 409,
          erro: 'Conflict',
          codigo: 'TENTATIVA_ENCERRADA',
          mensagem: 'mensagem do servidor que a tela nunca mostra',
          detalhes: { motivo: 'EXPIRADA' },
        },
        { status: 409 },
      );
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('A'));

    expect(await screen.findByText(textos.tentativa.tempoEsgotado)).toBeInTheDocument();
    expect(estadoNaTela()).toContain(textos.tentativa.estado.naoContadaDoTempo);
    expect(screen.getByRole('link', { name: textos.resultado.verResultado })).toHaveAttribute(
      'href',
      `/tentativas/${ID}/resultado`,
    );
    expect(screen.getAllByRole('radio').every((r) => (r as HTMLInputElement).disabled)).toBe(true);
    expect(itemDoMapa('Questão 1, não contada')).toBeInTheDocument();
    await waitFor(() => expect(s.gets).toBe(2)); // releu a tentativa
    expect(screen.queryByText(mensagemDoServidor)).not.toBeInTheDocument();
  });

  it('deve travar e dizer que já terminou quando o PUT volta 409 FINALIZADA', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () =>
      HttpResponse.json(
        {
          dataHora: 'x',
          status: 409,
          erro: 'Conflict',
          codigo: 'TENTATIVA_ENCERRADA',
          mensagem: 'x',
          detalhes: { motivo: 'FINALIZADA' },
        },
        { status: 409 },
      );
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('A'));

    expect(await screen.findByText(textos.tentativa.encerrada)).toBeInTheDocument();
    expect(estadoNaTela()).toContain(textos.tentativa.estado.naoContadaEncerrada);
    expect(screen.getAllByRole('radio').every((r) => (r as HTMLInputElement).disabled)).toBe(true);
  });

  it('deve avisar e reler a tentativa quando a questão não faz mais parte dela (404 QUESTAO_NAO_ENCONTRADA)', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () => erroDaApi(404, 'QUESTAO_NAO_ENCONTRADA');
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('A'));

    expect(
      await screen.findByText(textos.tentativa.questaoSumiu, { selector: 'p[role="alert"]' }),
    ).toBeInTheDocument();
    expect(estadoNaTela()).toContain(textos.tentativa.estado.questao);
    await waitFor(() => expect(s.gets).toBe(2));
  });

  it('deve voltar à lista com aviso quando a tentativa não existe (404 TENTATIVA_NAO_ENCONTRADA)', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () => erroDaApi(404, 'TENTATIVA_NAO_ENCONTRADA');
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('A'));

    expect(await screen.findByText(textos.provas.tentativaSumiu)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: textos.provas.titulo })).toBeVisible();
  });

  it('deve mostrar mensagem de defeito, sem reenvio sozinho, no 400', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () =>
      erroDaApi(400, 'VALIDACAO_FALHOU', { campos: [{ campo: 'alternativa', mensagem: 'x' }] });
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('A'));

    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.rejeitada));
    await new Promise((resolver) => setTimeout(resolver, 1300));
    expect(s.puts).toHaveLength(1);
  });

  it('deve dizer que a conta não tem acesso no 403', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () => erroDaApi(403, 'ACESSO_NEGADO');
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('A'));

    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.permissao));
    expect(
      screen.queryByRole('button', { name: textos.tentativa.tentarAgora }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [429, 'LIMITE_EXCEDIDO', 'limite'],
    [503, 'RECURSO_OCUPADO', 'ocupado'],
  ] as const)(
    'deve dizer os segundos do Retry-After no %i e reenviar sozinho depois desse tempo',
    async (status, codigo, tipo) => {
      const { aba } = await abaLogada();
      const s = criarServidor();
      s.aoPut = (n, corpo, questaoId) =>
        n === 1
          ? erroDaApi(status, codigo, { retryAfter: 1 })
          : HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
      renderizar(aba);
      await titulo(1);

      await digitando().click(radio('A'));

      await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado[tipo](1)));
      expect(s.puts).toHaveLength(1);
      await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva), {
        timeout: 4000,
      });
      expect(s.puts).toHaveLength(2);
    },
  );

  it('deve mostrar "Reenviando…" e o aviso global de conexão quando a rede cai, e reenviar sozinho quando volta', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = (n, corpo, questaoId) =>
      n === 1
        ? HttpResponse.error()
        : HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    renderizar(aba);
    await titulo(1);

    await digitando().click(radio('A'));

    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.reenviando(1)));
    expect(estadoNaTela()).toContain(textos.tentativa.semConexao(1));
    expect(screen.getByRole('button', { name: textos.tentativa.tentarAgora })).toBeEnabled();
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva), {
      timeout: 4000,
    });
    expect(estadoNaTela()).not.toContain(textos.tentativa.semConexao(1));
    expect(s.puts).toHaveLength(2);
  });

  it('deve reenviar já com "Tentar agora"', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = (n, corpo, questaoId) =>
      n === 1
        ? HttpResponse.error()
        : HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    renderizar(aba);
    await titulo(1);
    await digitando().click(radio('A'));
    await screen.findByRole('button', { name: textos.tentativa.tentarAgora });

    await digitando().click(screen.getByRole('button', { name: textos.tentativa.tentarAgora }));

    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));
    expect(s.puts).toHaveLength(2);
  });

  it('deve PARAR o reenvio de uma questão quando outra descobre que a tentativa encerrou', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = (_n, _corpo, questaoId) =>
      questaoId === Q1
        ? HttpResponse.error() // a primeira fica reenviando
        : HttpResponse.json(
            { codigo: 'TENTATIVA_ENCERRADA', status: 409, detalhes: { motivo: 'EXPIRADA' } },
            { status: 409 },
          );
    renderizar(aba);
    await titulo(1);
    const usuario = digitando();
    await usuario.click(radio('A'));
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.reenviando(1)));
    await usuario.click(screen.getByRole('button', { name: textos.tentativa.proxima }));
    await titulo(2);

    await usuario.click(radio('B')); // esta recebe o 409

    expect(await screen.findByText(textos.tentativa.tempoEsgotado)).toBeInTheDocument();
    const antes = s.puts.length;
    await new Promise((resolver) => setTimeout(resolver, 1500)); // o reenvio de 1 s NÃO acontece
    expect(s.puts).toHaveLength(antes);
    expect(itemDoMapa('Questão 1, não contada')).toBeInTheDocument();
  });
});

describe('troca de conta e perda de sessão (D243, D245, D257)', () => {
  it('deve PARAR e não enviar o pendente quando outro aluno entra neste navegador (S-conta)', async () => {
    const canal = 'canal-da-prova-troca';
    const { aba } = await abaLogada(canal);
    const s = criarServidor();
    s.aoPut = () => erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 1 }); // fica um reenvio agendado
    renderizar(aba);
    await titulo(1);
    await digitando().click(radio('A'));
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.ocupado(1)));

    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(5))),
      http.get(ME, () =>
        HttpResponse.json({ ...USUARIO_FICTICIO, id: '22222222-2222-4222-8222-222222222222' }),
      ),
    );
    const outra = criarAba({ canal });
    await outra.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA); // o aluno B entra em outra aba

    expect(await screen.findByText(textos.sessao.outraConta)).toBeInTheDocument();
    const antes = s.puts.length;
    await new Promise((resolver) => setTimeout(resolver, 1500));
    expect(s.puts).toHaveLength(antes); // nada pendente da conta A saiu depois da troca
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('deve PARAR e ir ao login com o aviso quando a sessão é perdida', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () => HttpResponse.error();
    renderizar(aba);
    await titulo(1);
    await digitando().click(radio('A'));
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.reenviando(1)));

    await aba.gerente.perderSessao();

    expect(await screen.findByText(textos.sessao.terminou)).toBeInTheDocument();
    const antes = s.puts.length;
    await new Promise((resolver) => setTimeout(resolver, 1500));
    expect(s.puts).toHaveLength(antes);
  });

  it('deve PARAR o reenvio quando a tela é fechada (voltar à lista)', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    s.aoPut = () => HttpResponse.error();
    renderizar(aba);
    await titulo(1);
    await digitando().click(radio('A'));
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.reenviando(1)));

    await digitando().click(screen.getByRole('link', { name: textos.tentativa.sairDaProva }));
    await screen.findByRole('heading', { level: 2, name: textos.provas.titulo });
    const antes = s.puts.length;
    await new Promise((resolver) => setTimeout(resolver, 1500));

    expect(s.puts).toHaveLength(antes);
  });
});

describe('pendências ao sair da página (beforeunload)', () => {
  it('deve pedir confirmação SÓ enquanto há resposta não enviada', async () => {
    const { aba } = await abaLogada();
    const porta = criarPorta();
    const s = criarServidor();
    s.aoPut = async (_n, corpo, questaoId) => {
      await porta.promessa;
      return HttpResponse.json({ questaoId, alternativa: corpo.alternativa, tempoGastoMs: null });
    };
    renderizar(aba);
    await titulo(1);
    const sair = () => {
      const evento = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(evento);
      return evento.defaultPrevented;
    };
    expect(sair()).toBe(false); // sem pendência, não pede nada

    await digitando().click(radio('A'));
    await waitFor(() => expect(s.puts).toHaveLength(1));
    expect(sair()).toBe(true); // com resposta ainda não confirmada, pede

    porta.abrir();
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));
    expect(sair()).toBe(false); // confirmada: volta a não pedir
  });
});

describe('navegação, mapa e revisão', () => {
  it('deve mostrar "3 de N", o espaço do contador e o título da questão', async () => {
    const { aba } = await abaLogada();
    criarServidor({ tentativa: tentativa({ questoes: [questao(1), questao(2), questao(3)] }) });
    renderizar(aba);

    await titulo(1, 3);

    expect(screen.getByText(textos.tentativa.progresso(1, 3))).toBeVisible();
    expect(document.querySelector('[data-espaco-do-contador]')).not.toBeNull();
    expect(screen.getByRole('group', { name: textos.tentativa.navegacao })).toBeVisible();
  });

  it('deve desabilitar Anterior e Próxima nas pontas e levar o FOCO ao título da questão ao trocar', async () => {
    const { aba } = await abaLogada();
    criarServidor({ tentativa: tentativa({ questoes: [questao(1), questao(2), questao(3)] }) });
    renderizar(aba);
    await titulo(1, 3);
    const usuario = digitando();
    const anterior = () => screen.getByRole('button', { name: textos.tentativa.anterior });
    const proxima = () => screen.getByRole('button', { name: textos.tentativa.proxima });

    expect(anterior()).toBeDisabled();
    expect(proxima()).toBeEnabled();
    await usuario.click(proxima());
    const botoesDeFinalizar = () =>
      within(screen.getByRole('group', { name: textos.tentativa.navegacao })).getAllByRole(
        'button',
        {
          name: textos.tentativa.finalizar.botao,
        },
      );
    expect(botoesDeFinalizar()).toHaveLength(1); // só o do painel do mapa; fora da última questão o rodapé não tem "Finalizar prova"
    expect(await titulo(2, 3)).toHaveFocus();
    expect(screen.getByRole('heading', { level: 2 })).toHaveAttribute('tabindex', '-1');
    await usuario.click(proxima());
    expect(await titulo(3, 3)).toHaveFocus();
    // TROCADO DE PROPÓSITO NA 4d (D264): na última questão o "Próxima" desabilitado dá lugar ao "Finalizar prova" (que aparece SÓ ali no rodapé).
    expect(screen.queryByRole('button', { name: textos.tentativa.proxima })).toBeNull();
    expect(botoesDeFinalizar()).toHaveLength(2); // o do painel do mapa e o do rodapé
    for (const botao of botoesDeFinalizar()) expect(botao).toBeEnabled();
    expect(anterior()).toBeEnabled();
    await usuario.click(anterior());
    expect(await titulo(2, 3)).toHaveFocus();
    expect(screen.getByText('Enunciado fictício 2')).toBeVisible();
  });

  it('deve levar ao escolhido no mapa, com o foco no título, e fechar o painel', async () => {
    const { aba } = await abaLogada();
    criarServidor({ tentativa: tentativa({ questoes: [questao(1), questao(2), questao(3)] }) });
    renderizar(aba);
    await titulo(1, 3);

    await digitando().click(itemDoMapa('Questão 3, sem resposta'));

    expect(await titulo(3, 3)).toHaveFocus();
    expect(itemDoMapa('Questão 3, sem resposta')).toHaveAttribute('aria-current', 'true');
    expect(itemDoMapa('Questão 1, sem resposta')).not.toHaveAttribute('aria-current');
  });

  it('deve dar nome acessível completo e estado em texto e símbolo no mapa (não só cor)', async () => {
    const { aba } = await abaLogada();
    criarServidor();
    renderizar(aba);
    await titulo(1);
    const usuario = digitando();

    expect(itemDoMapa('Questão 1, sem resposta')).toHaveTextContent(
      `1${textos.tentativa.simbolo.vazia}`,
    );
    await usuario.click(radio('B'));
    await waitFor(() => expect(itemDoMapa('Questão 1, respondida')).toBeInTheDocument());
    expect(itemDoMapa('Questão 1, respondida')).toHaveTextContent(
      `1${textos.tentativa.simbolo.salva}`,
    );
    await usuario.click(screen.getByRole('button', { name: textos.tentativa.marcarRevisar }));

    expect(itemDoMapa('Questão 1, respondida, marcada para revisar')).toHaveTextContent(
      `1${textos.tentativa.simbolo.salva}${textos.tentativa.simbolo.marcada}`,
    );
    expect(screen.getByText(textos.tentativa.mapaResumo(1, 2))).toBeVisible();
    // O painel é uma divulgação nativa: fechado por padrão; ao abrir, a legenda em texto aparece.
    expect(screen.getByText(textos.tentativa.legenda)).not.toBeVisible();
    await usuario.click(screen.getByText(textos.tentativa.mapaResumo(1, 2)));
    expect(screen.getByText(textos.tentativa.legenda)).toBeVisible();
    expect(screen.getByRole('button', { name: textos.tentativa.desmarcarRevisar })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('deve marcar e desmarcar a revisão SEM nenhuma requisição (só local)', async () => {
    const { aba } = await abaLogada();
    const s = criarServidor();
    renderizar(aba);
    await titulo(1);
    await waitFor(() => expect(s.gets).toBe(1));
    const usuario = digitando();

    await usuario.click(screen.getByRole('button', { name: textos.tentativa.marcarRevisar }));
    expect(itemDoMapa('Questão 1, sem resposta, marcada para revisar')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: textos.tentativa.desmarcarRevisar }));
    expect(itemDoMapa('Questão 1, sem resposta')).toBeInTheDocument();
    await new Promise((resolver) => setTimeout(resolver, 100));

    expect(s.puts).toHaveLength(0);
    expect(s.gets).toBe(1);
  });

  it('deve pôr "Marcar para revisar" entre "Anterior" e "Próxima questão"', async () => {
    const { aba } = await abaLogada();
    criarServidor();
    renderizar(aba);
    await titulo(1);

    const barra = screen.getByRole('group', { name: textos.tentativa.navegacao });
    const botoes = [...barra.querySelectorAll(':scope > button')].map((b) => b.textContent);
    expect(botoes).toEqual([
      textos.tentativa.anterior,
      textos.tentativa.marcarRevisar,
      textos.tentativa.proxima,
    ]);
  });

  it('deve mostrar a etiqueta "Revisar" só na questão marcada', async () => {
    const { aba } = await abaLogada();
    criarServidor();
    renderizar(aba);
    await titulo(1);
    const usuario = digitando();
    const etiqueta = () => screen.queryByText(textos.tentativa.etiquetaRevisar);
    expect(etiqueta()).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: textos.tentativa.marcarRevisar }));
    expect(etiqueta()).toBeVisible();

    await usuario.click(screen.getByRole('button', { name: textos.tentativa.proxima }));
    expect(etiqueta()).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: textos.tentativa.anterior }));
    expect(etiqueta()).toBeVisible();

    await usuario.click(screen.getByRole('button', { name: textos.tentativa.desmarcarRevisar }));
    expect(etiqueta()).not.toBeInTheDocument();
  });

  it('deve ligar o rádio ao enunciado e ao título (grupo nomeado) e usar rádios nativos', async () => {
    const { aba } = await abaLogada();
    criarServidor();
    renderizar(aba);
    await titulo(1);

    const grupo = screen.getByRole('radiogroup', { name: /Questão 1 de 2.*Enunciado fictício 1/s });
    expect(within(grupo).getAllByRole('radio')).toHaveLength(5);
    expect(grupo.querySelector('input[type="radio"]')).not.toBeNull();
  });

  it('deve não ter atalhos de teclado próprios (nenhum atalho global muda de questão)', async () => {
    const { aba } = await abaLogada();
    criarServidor();
    renderizar(aba);
    await titulo(1);

    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'n' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight', altKey: true });

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      textos.tentativa.tituloDaQuestao(1, 2),
    );
  });
});

const mensagemDoServidor = 'mensagem do servidor que a tela nunca mostra';

describe('o gabarito e a correção nunca aparecem (D252, D205)', () => {
  function tudoNoDom(): string {
    const pedacos: string[] = [document.body.textContent ?? ''];
    for (const elemento of document.body.querySelectorAll('*')) {
      for (const atributo of elemento.attributes) pedacos.push(atributo.name, atributo.value);
    }
    return pedacos.join('\n');
  }

  it('deve ignorar gabarito, explicação e "correta" que o servidor mande por engano na tentativa e no PUT', async () => {
    const { aba } = await abaLogada();
    const hostil = (n: number) =>
      questao(n, {
        gabarito: 'GAB-MARCADOR-77',
        explicacao: 'EXPL-MARCADOR-77',
        correta: 'COR-MARCADOR-77',
        alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({
          letra,
          texto: `Opção ${letra}`,
          gabarito: 'GAB-MARCADOR-77',
          correta: 'COR-MARCADOR-77',
        })),
      });
    const s = criarServidor({
      tentativa: tentativa({
        questoes: [hostil(1), hostil(2)],
        gabarito: 'GAB-MARCADOR-77',
        respostas: [
          {
            questaoId: Q2,
            alternativa: 'A',
            tempoGastoMs: null,
            correta: 'COR-MARCADOR-77',
            gabarito: 'GAB-MARCADOR-77',
          } as never,
        ],
      }),
    });
    s.aoPut = (_n, corpo, questaoId) =>
      HttpResponse.json({
        questaoId,
        alternativa: corpo.alternativa,
        tempoGastoMs: null,
        correta: true,
        gabarito: 'GAB-MARCADOR-77',
        explicacao: 'EXPL-MARCADOR-77',
      });
    renderizar(aba, { cache: tentativa({ questoes: [hostil(1), hostil(2)] }) });
    await titulo(1);
    await digitando().click(radio('C'));
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));

    const dom = tudoNoDom();

    for (const marcador of MARCADORES) expect(dom).not.toContain(marcador);
    expect(dom).not.toMatch(/gabarito|explica[cç][aã]o/i);
  });

  it('deve nunca dizer "certa", "errada" ou parecido, em nenhum estado, mesmo devolvendo a alternativa', async () => {
    const { aba } = await abaLogada();
    criarServidor();
    renderizar(aba);
    await titulo(1);
    const usuario = digitando();
    const proibido =
      /\b(certa|certo|errada|errado|correta|correto|incorreta|incorreto|acertou|errou|acerto|erro de)\b/i;

    await usuario.click(radio('A'));
    await waitFor(() => expect(estadoNaTela()).toContain(textos.tentativa.estado.salva));
    expect(document.body.textContent).not.toMatch(proibido);
    await usuario.click(screen.getByRole('button', { name: textos.tentativa.marcarRevisar }));
    expect(document.body.textContent).not.toMatch(proibido);
    expect(tudoNoDom()).not.toMatch(/aria-label="[^"]*(certa|errada)/i);
  });
});
