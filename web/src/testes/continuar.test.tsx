import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { textos } from '../textos';
import {
  criarAba,
  erroDaApi,
  parDeTokens,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// O cartão "Continuar" do início. Conteúdo FICTÍCIO.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const t = textos.painel;

const itemDaLista = (status: string) => ({
  id: ID,
  provaId: uuid(1),
  tituloDaProva: 'Prova fictícia pela metade',
  status,
  iniciadaEm: '2026-12-08T12:00:00.000Z',
  prazoEm: '2026-12-08T13:00:00.000Z',
  finalizadaEm: null,
  acertos: null,
  nota: null,
  total: 3,
});

const tentativa = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  provaId: uuid(1),
  status: 'EM_ANDAMENTO',
  iniciadaEm: '2026-12-08T12:00:00.000Z',
  prazoEm: '2026-12-08T13:00:00.000Z',
  finalizadaEm: null,
  nota: null,
  tempoRestanteSegundos: 1030,
  questoes: [1, 2, 3].map((n) => ({ questaoId: uuid(100 + n), ordem: n })),
  respostas: [
    { questaoId: uuid(101), alternativa: 'B' },
    { questaoId: uuid(102), alternativa: null },
  ],
  ...extra,
});

async function abrirOInicio(lista: () => Response, detalhe = () => HttpResponse.json(tentativa())) {
  const aba = criarAba({});
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  servidor.use(
    http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(parDeTokens(2))),
    http.get(url('/api/v1/me'), () => HttpResponse.json(USUARIO_FICTICIO)),
    http.get(url('/api/v1/provas'), () =>
      HttpResponse.json({ conteudo: [], pagina: 0, totalPaginas: 0, totalElementos: 0 }),
    ),
    http.get(url('/api/v1/tentativas'), lista),
    http.get(url('/api/v1/tentativas/:id'), detalhe),
  );
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={['/']}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText(textos.provas.vazio);
}

const paginaCom = (status: string) => () =>
  HttpResponse.json({
    conteudo: [itemDaLista(status)],
    pagina: 0,
    totalPaginas: 1,
    totalElementos: 1,
  });

describe('o cartao "Continuar" do inicio', () => {
  it('deve levar a primeira questao sem resposta quando ha uma prova em andamento', async () => {
    await abrirOInicio(paginaCom('EM_ANDAMENTO'));

    const link = await screen.findByRole('link', { name: t.continuarDaQuestao(2) });

    expect(link).toHaveAttribute('href', `/tentativas/${ID}`);
    expect(screen.getByText(t.minutos(18))).toBeVisible();
    expect(screen.getByText(t.respondidas(1, 3))).toBeInTheDocument();
  });

  it('deve NAO aparecer quando a unica tentativa ja terminou', async () => {
    await abrirOInicio(paginaCom('FINALIZADA'));
    await new Promise((resolver) => setTimeout(resolver, 50));

    expect(screen.queryByRole('region', { name: t.emAndamento })).toBeNull();
  });

  it('deve NAO aparecer, sem erro na tela, quando a busca falha', async () => {
    await abrirOInicio(() => erroDaApi(500, 'ERRO_INTERNO'));
    await new Promise((resolver) => setTimeout(resolver, 50));

    expect(screen.queryByRole('region', { name: t.emAndamento })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('deve NAO aparecer quando o tempo da tentativa ja acabou', async () => {
    await abrirOInicio(paginaCom('EM_ANDAMENTO'), () =>
      HttpResponse.json(tentativa({ tempoRestanteSegundos: 0 })),
    );
    await new Promise((resolver) => setTimeout(resolver, 50));

    expect(screen.queryByRole('region', { name: t.emAndamento })).toBeNull();
  });
});
