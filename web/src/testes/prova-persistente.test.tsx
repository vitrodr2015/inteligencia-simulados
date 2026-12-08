import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { criarArmazenamentoDaFila, type ArmazenamentoDaFila } from '../fila/armazenamentoDaFila';
import { abrirBanco } from '../sessao/armazenamento';
import { textos } from '../textos';
import {
  criarAba,
  parDeTokens,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
  fecharAbas,
} from './ajudas';
import { servidor } from './servidor';

// A tela da prova com a fila PERSISTIDA (fatia 5a): retomar depois de recarregar, aviso de falha, marcas e pagehide.
// "Recarregar" = desmontar a tela e montar outra aba sobre o MESMO banco falso. Dados FICTÍCIOS.

const REFRESH = url('/api/v1/auth/refresh');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const RESPOSTA = url('/api/v1/tentativas/:id/respostas/:questaoId');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const Q1 = uuid(101);
const Q2 = uuid(102);
const CONTA = USUARIO_FICTICIO.id;
const AGORA = 1_700_000_000_000; // o `relogio.agora` das abas de teste
const VALE = AGORA + 3_600_000;
/** O que o app grava: o `prazoEm` da tentativa deste teste + 10 minutos. */
const VALE_DO_APP = Date.parse('2026-12-07T13:30:00.000Z') + 10 * 60 * 1000;

const questao = (n: number) => ({
  questaoId: uuid(100 + n),
  ordem: n,
  versao: 1,
  enunciado: `Enunciado fictício ${n}`,
  textoApoio: null,
  grupoApoio: null,
  imagemUrl: null,
  alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({ letra, texto: `Opção ${letra}` })),
});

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
    respostas: [] as { questaoId: string; alternativa: string | null; tempoGastoMs: null }[],
    ...extra,
  };
}

function criarServidor(inicial: Record<string, unknown> = {}) {
  const estado = {
    gets: 0,
    puts: [] as { questaoId: string; corpo: string }[],
    tentativa: tentativa(inicial),
    aoPut: null as ((n: number) => Response | Promise<Response>) | null,
  };
  servidor.use(
    http.get(TENTATIVA, () => {
      estado.gets++;
      return HttpResponse.json(estado.tentativa);
    }),
    http.put(RESPOSTA, async ({ request, params }) => {
      const corpo = await request.text();
      estado.puts.push({ questaoId: String(params.questaoId), corpo });
      if (estado.aoPut) return estado.aoPut(estado.puts.length);
      const { alternativa } = JSON.parse(corpo) as { alternativa: string | null };
      return HttpResponse.json({
        questaoId: String(params.questaoId),
        alternativa,
        tempoGastoMs: null,
      });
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

async function abaLogada(opcoes: Parameters<typeof criarAba>[0] = {}) {
  const aba = criarAba({ banco: 'banco-5a', ...opcoes });
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  let renovacoes = 0;
  servidor.use(
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
  );
  return aba;
}

function renderizar(aba: ReturnType<typeof criarAba>) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[`/tentativas/${ID}`]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const titulo = (n: number) =>
  screen.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(n, 2) });
const radio = (letra: string) => screen.getByRole('radio', { name: new RegExp(`^${letra}\\) `) });
const textoNaTela = (texto: string) => screen.queryByText(texto, { exact: false }) !== null;

const registro = (questaoId: string, alternativa: string | null, sequencia: number) => ({
  contaId: CONTA,
  tentativaId: ID,
  questaoId,
  alternativa,
  sequencia,
  estado: 'pendente' as const,
  atualizadoEm: AGORA,
  validaAte: VALE,
});

async function doDisco(arm: ArmazenamentoDaFila) {
  return (await arm.carregar(CONTA, ID, AGORA)).pendentes;
}

/** Simula "recarregar a página": desmonta a tela e fecha a aba; o banco falso fica. */
function recarregar() {
  cleanup();
  fecharAbas();
}

describe('retomar depois de recarregar', () => {
  it('deve mostrar o que estava pendente no disco como escolha local, REENVIAR, e o GET nunca o sobrescreve', async () => {
    const aba = await abaLogada();
    await aba.armazenamentoDaFila.gravarLote([{ tipo: 'gravar', registro: registro(Q1, 'B', 3) }]);
    // o servidor tem C na questão 1 (outra versão) e D na questão 2
    const s = criarServidor({
      respostas: [
        { questaoId: Q1, alternativa: 'C', tempoGastoMs: null },
        { questaoId: Q2, alternativa: 'D', tempoGastoMs: null },
      ],
    });

    renderizar(aba);
    await titulo(1);

    expect(radio('B')).toBeChecked(); // a escolha local pendente, não a do servidor
    expect(radio('C')).not.toBeChecked();
    await waitFor(() => expect(s.puts).toHaveLength(1));
    expect(s.puts[0]).toEqual({ questaoId: Q1, corpo: '{"alternativa":"B"}' }); // só a alternativa, nunca tempoGastoMs
    await waitFor(async () => expect(await doDisco(aba.armazenamentoDaFila)).toEqual([]));
    expect(radio('B')).toBeChecked();
  });

  it('deve só habilitar o GET e a prova depois de a fila carregada (aviso para fechar as outras abas enquanto o banco está bloqueado)', async () => {
    const base = criarArmazenamentoDaFila(abrirBanco('banco-5a'));
    const bloqueado: ArmazenamentoDaFila = {
      ...base,
      carregar: (_c, _t, _a, opcoes) => {
        opcoes?.aoBloquear?.();
        return new Promise(() => undefined);
      },
    };
    const aba = await abaLogada({ armazenamentoDaFila: bloqueado });
    const s = criarServidor();

    renderizar(aba);

    expect(await screen.findByText(textos.tentativa.armazenamento.bloqueado)).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 50));
    });
    expect(s.gets).toBe(0); // nenhum GET antes de a fila estar carregada
  });

  it('deve RECARREGAR a página e achar a escolha que não chegou ao servidor, e reenviá-la uma vez', async () => {
    const aba1 = await abaLogada();
    const s = criarServidor();
    s.aoPut = () => HttpResponse.error(); // o servidor nunca recebe
    renderizar(aba1);
    await titulo(1);
    fireEvent.click(radio('D'));
    await waitFor(() => expect(s.puts.length).toBeGreaterThanOrEqual(1));
    expect(await doDisco(aba1.armazenamentoDaFila)).toEqual([
      { ...registro(Q1, 'D', 1), validaAte: VALE_DO_APP },
    ]);

    recarregar(); // a página recarrega: a memória se perde, o disco fica
    s.aoPut = null; // a rede voltou
    const aba2 = await abaLogada();
    const antes = s.puts.length;
    renderizar(aba2);
    await titulo(1);

    expect(radio('D')).toBeChecked(); // a escolha voltou, pendente
    await waitFor(() => expect(s.puts.length).toBe(antes + 1));
    expect(s.puts.at(-1)).toEqual({ questaoId: Q1, corpo: '{"alternativa":"D"}' });
    await waitFor(async () => expect(await doDisco(aba2.armazenamentoDaFila)).toEqual([]));
  });

  it('deve DESCARTAR a fila e as marcas, sem reenviar, quando o GET mostra a tentativa ENCERRADA', async () => {
    const aba = await abaLogada();
    await aba.armazenamentoDaFila.gravarLote([
      { tipo: 'gravar', registro: registro(Q1, 'B', 3) },
      {
        tipo: 'gravarMarcas',
        registro: {
          contaId: CONTA,
          tentativaId: ID,
          questaoIds: [Q1],
          atualizadoEm: AGORA,
          validaAte: VALE,
        },
      },
    ]);
    const s = criarServidor({ status: 'FINALIZADA', tempoRestanteSegundos: null });

    renderizar(aba);

    await waitFor(() => expect(textoNaTela(textos.tentativa.encerrada)).toBe(true));
    await waitFor(async () =>
      expect(await aba.armazenamentoDaFila.carregar(CONTA, ID, AGORA)).toEqual({
        pendentes: [],
        naoContadas: [],
        marcas: [],
      }),
    );
    expect(s.puts).toHaveLength(0); // nada reenviado
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  it('NÃO deve ler nem enviar a fila de OUTRA conta', async () => {
    const aba = await abaLogada();
    await aba.armazenamentoDaFila.gravarLote([
      { tipo: 'gravar', registro: { ...registro(Q1, 'B', 3), contaId: 'outra-conta' } },
    ]);
    const s = criarServidor();

    renderizar(aba);
    await titulo(1);

    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 50));
    });
    expect(s.puts).toHaveLength(0);
  });
});

describe('marcas de revisão persistidas', () => {
  it('deve as marcas VOLTAREM depois de recarregar, sem criar resposta pendente', async () => {
    const aba1 = await abaLogada();
    const s = criarServidor();
    renderizar(aba1);
    await titulo(1);
    fireEvent.click(screen.getByRole('button', { name: textos.tentativa.marcarRevisar }));
    await waitFor(async () =>
      expect((await aba1.armazenamentoDaFila.carregar(CONTA, ID, AGORA)).marcas).toEqual([Q1]),
    );
    expect(await doDisco(aba1.armazenamentoDaFila)).toEqual([]); // uma marca NÃO é uma resposta pendente
    expect(s.puts).toHaveLength(0);

    recarregar();
    const aba2 = await abaLogada();
    renderizar(aba2);
    await titulo(1);

    expect(
      screen.getByRole('button', { name: 'Questão 1, sem resposta, marcada para revisar' }),
    ).toBeInTheDocument();
    expect(s.puts).toHaveLength(0);
  });
});

describe('o aviso de falha do armazenamento (D275)', () => {
  const AVISO = 'As respostas não ficarão guardadas se você fechar esta página.';

  it('deve mostrar o texto EXATO em role="status" e seguir só em memória quando a LEITURA falha', async () => {
    const base = criarArmazenamentoDaFila(abrirBanco('banco-5a'));
    const aba = await abaLogada({
      armazenamentoDaFila: { ...base, carregar: () => Promise.reject(new Error('sem banco')) },
    });
    const s = criarServidor();

    renderizar(aba);
    await titulo(1);

    const aviso = screen.getByText(AVISO);
    expect(textos.tentativa.armazenamento.falhou).toBe(AVISO);
    expect(aviso).toHaveAttribute('role', 'status');
    fireEvent.click(radio('A')); // a prova nunca bloqueia por isso
    await waitFor(() => expect(s.puts).toHaveLength(1));
    expect(radio('A')).toBeChecked();
  });

  it('deve mostrar o aviso quando a GRAVAÇÃO falha (cota cheia) e mandar o PUT assim mesmo', async () => {
    const base = criarArmazenamentoDaFila(abrirBanco('banco-5a'));
    const aba = await abaLogada({
      armazenamentoDaFila: {
        ...base,
        gravarLote: () => Promise.reject(new DOMException('cheio', 'QuotaExceededError')),
      },
    });
    const s = criarServidor();
    renderizar(aba);
    await titulo(1);
    expect(screen.queryByText(AVISO)).toBeNull(); // sem falha, sem aviso

    fireEvent.click(radio('B'));

    await waitFor(() => expect(s.puts).toHaveLength(1));
    expect(await screen.findByText(AVISO)).toHaveAttribute('role', 'status');
  });
});

describe('gravar ao sair da página (pagehide e visibilitychange oculto)', () => {
  // Lote de 60 s: nada o grava sozinho durante o teste; só o evento da página.
  const tempos = { atrasoDoLoteMs: 60_000, limiteDaGravacaoMs: 30_000 };

  it.each([
    ['pagehide', () => window.dispatchEvent(new Event('pagehide'))],
    [
      'visibilitychange oculto',
      () => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      },
    ],
  ])('deve gravar o lote já no %s, sem esperar', async (_nome, disparar) => {
    const aba = await abaLogada({ temposDaFila: tempos });
    criarServidor();
    renderizar(aba);
    await titulo(1);
    fireEvent.click(radio('C'));
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 20));
    });
    expect(await doDisco(aba.armazenamentoDaFila)).toEqual([]); // ainda no lote

    await act(async () => {
      disparar();
      await new Promise((resolver) => setTimeout(resolver, 50));
    });

    expect(await doDisco(aba.armazenamentoDaFila)).toEqual([
      { ...registro(Q1, 'C', 1), validaAte: VALE_DO_APP },
    ]);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });
});
