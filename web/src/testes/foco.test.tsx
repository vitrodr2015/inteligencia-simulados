import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { useEffect, useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { useFocoNoTitulo } from '../foco/useFocoNoTitulo';
import { textos } from '../textos';
import { criarAba, parDeTokens, TOKEN_DE_REFRESH, url, USUARIO_FICTICIO } from './ajudas';
import { servidor } from './servidor';

// Foco ao abrir uma tela e "Pular para o conteúdo" (D290). Todo conteúdo é FICTÍCIO.
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PROVAS = url('/api/v1/provas');
const TENTATIVAS = url('/api/v1/tentativas');
const TENTATIVA = url('/api/v1/tentativas/:id');

const pagina = (conteudo: unknown[]) => ({
  conteudo,
  pagina: 0,
  tamanho: 20,
  totalElementos: conteudo.length,
  totalPaginas: conteudo.length === 0 ? 0 : 1,
});

const tentativa = {
  id: uuid(7),
  provaId: uuid(1),
  status: 'EM_ANDAMENTO',
  iniciadaEm: '2026-12-07T12:00:00.000Z',
  prazoEm: '2026-12-07T13:30:00.000Z',
  finalizadaEm: null,
  nota: null,
  tempoRestanteSegundos: 5400,
  questoes: [
    {
      questaoId: uuid(101),
      ordem: 1,
      versao: 1,
      enunciado: 'Enunciado fictício 1',
      textoApoio: null,
      grupoApoio: null,
      imagemUrl: null,
      alternativas: ['A', 'B'].map((letra) => ({ letra, texto: `Opção ${letra}` })),
    },
  ],
  respostas: [],
};

async function abaLogada() {
  const aba = criarAba();
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  servidor.use(
    http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(parDeTokens(1))),
    http.get(url('/api/v1/me'), () => HttpResponse.json(USUARIO_FICTICIO)),
    http.get(PROVAS, () =>
      HttpResponse.json(
        pagina([
          {
            id: uuid(1),
            titulo: 'Prova fictícia 1',
            banca: 'Banca Fictícia',
            ano: 2025,
            semestre: 1,
            duracaoMinutos: 90,
            quantidadeQuestoes: 1,
            fonteUrl: null,
            publicadaEm: '2026-12-01T12:00:00.000Z',
          },
        ]),
      ),
    ),
    http.get(TENTATIVAS, () => HttpResponse.json(pagina([]))),
    http.post(TENTATIVAS, () => HttpResponse.json(tentativa, { status: 201 })),
    http.get(TENTATIVA, () => HttpResponse.json(tentativa)),
  );
  return aba;
}

function renderizar(caminho: string, aba: ReturnType<typeof criarAba>) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const usuario = () => userEvent.setup({ delay: null });
const tituloDe = (nome: string) => screen.getByRole('heading', { level: 1, name: nome });
const focoNo = (el: HTMLElement) => waitFor(() => expect(el).toHaveFocus());

describe('foco no título ao abrir a tela', () => {
  it('deve_focar_o_titulo_do_painel_e_da_lista_de_provas_quando_se_vai_para_o_inicio', async () => {
    const aba = await abaLogada();
    renderizar('/rota-que-nao-existe', aba);
    await screen.findByRole('heading', { level: 1, name: textos.naoEncontrada.titulo });

    await usuario().click(screen.getByRole('link', { name: textos.naoEncontrada.voltar }));

    const titulo = await screen.findByRole('heading', { level: 1, name: /Olá/ });
    await focoNo(titulo);
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' }),
    ).toBeVisible();
    expect(titulo).toHaveFocus(); // a lista que chegou depois não tirou o foco
  });

  it('deve_focar_o_titulo_de_entrar_e_de_cadastrar_quando_a_conta_esta_deslogada', async () => {
    const aba = criarAba(); // sem sessão
    renderizar('/rota-que-nao-existe', aba);
    await screen.findByRole('heading', { level: 1, name: textos.naoEncontrada.titulo });

    await usuario().click(screen.getByRole('link', { name: textos.naoEncontrada.voltar })); // "/" manda para /entrar
    await focoNo(await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }));

    await usuario().click(screen.getByRole('link', { name: textos.entrar.criarConta }));
    await focoNo(await screen.findByRole('heading', { level: 1, name: textos.cadastro.titulo }));
  });

  it('deve_focar_o_titulo_da_prova_quando_ela_abre_pelo_botao_iniciar', async () => {
    const aba = await abaLogada();
    renderizar('/', aba);
    await usuario().click(
      await screen.findByRole('button', { name: textos.provas.iniciarProva('Prova fictícia 1') }),
    );

    await focoNo(await screen.findByRole('heading', { level: 1, name: textos.tentativa.titulo }));
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(1, 1),
      }),
    ).toBeVisible();
  });

  it('deve_focar_o_titulo_do_historico_quando_se_abre_pelo_link_do_cabecalho', async () => {
    const aba = await abaLogada();
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 1, name: /Olá/ });

    await usuario().click(screen.getByRole('link', { name: textos.historico.linkDoCabecalho }));

    await focoNo(await screen.findByRole('heading', { level: 1, name: textos.historico.titulo }));
  });

  it('deve_manter_o_foco_na_troca_de_questao_no_titulo_da_questao_como_antes', async () => {
    const aba = await abaLogada();
    const duas = {
      ...tentativa,
      questoes: [
        tentativa.questoes[0]!,
        { ...tentativa.questoes[0]!, questaoId: uuid(102), ordem: 2, enunciado: 'Enunciado 2' },
      ],
    };
    servidor.use(http.get(TENTATIVA, () => HttpResponse.json(duas)));
    renderizar(`/tentativas/${uuid(7)}`, aba);
    await screen.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });

    await usuario().click(screen.getByRole('button', { name: textos.tentativa.proxima }));

    await focoNo(
      await screen.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(2, 2),
      }),
    );
  });

  it('deve_deixar_a_pagina_recem_aberta_sem_foco_movido_para_o_pular_ser_o_primeiro_tab', async () => {
    const aba = await abaLogada();
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.body).toHaveFocus();
  });
});

function PaginaA() {
  return (
    <main>
      <h1>A</h1>
      <Link to="/b">ir para B</Link>
    </main>
  );
}
function PaginaB() {
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => campo.current?.focus(), []);
  return (
    <>
      <h1>B</h1>
      <label>
        campo
        <input ref={campo} />
      </label>
    </>
  );
}
function Casca() {
  const principal = useRef<HTMLElement>(null);
  useFocoNoTitulo(principal);
  return (
    <main ref={principal}>
      <Routes>
        <Route path="/" element={<PaginaA />} />
        <Route path="/b" element={<PaginaB />} />
      </Routes>
    </main>
  );
}

describe('foco central não rouba o foco de um campo em uso', () => {
  it('deve_deixar_o_foco_no_campo_quando_a_nova_tela_ja_o_pos_la', async () => {
    render(
      <MemoryRouter>
        <Casca />
      </MemoryRouter>,
    );
    await usuario().click(screen.getByRole('link', { name: 'ir para B' }));
    await screen.findByRole('heading', { level: 1, name: 'B' });
    await new Promise((r) => setTimeout(r, 50));

    expect(screen.getByLabelText('campo')).toHaveFocus();
  });

  it('deve_focar_o_titulo_quando_nada_esta_em_uso', async () => {
    function Simples() {
      const principal = useRef<HTMLElement>(null);
      useFocoNoTitulo(principal);
      return (
        <main ref={principal}>
          <Routes>
            <Route path="/" element={<Link to="/c">ir para C</Link>} />
            <Route path="/c" element={<h1>C</h1>} />
          </Routes>
        </main>
      );
    }
    render(
      <MemoryRouter>
        <Simples />
      </MemoryRouter>,
    );
    await usuario().click(screen.getByRole('link', { name: 'ir para C' }));

    await focoNo(await screen.findByRole('heading', { level: 1, name: 'C' }));
    expect(tituloDe('C')).toHaveAttribute('tabindex', '-1');
  });
});

describe('"Pular para o conteúdo"', () => {
  it('deve_mover_o_foco_para_o_main_sem_acrescentar_hash_a_url', async () => {
    const aba = await abaLogada();
    renderizar('/rota-que-nao-existe', aba);
    await screen.findByRole('heading', { level: 1, name: textos.naoEncontrada.titulo });
    window.location.hash = '';

    await usuario().click(screen.getByRole('link', { name: textos.app.pularParaOConteudo }));

    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.hash).toBe('');
  });

  it('deve_continuar_sendo_ancora_para_o_main_quando_nao_ha_javascript', async () => {
    const aba = await abaLogada();
    renderizar('/rota-que-nao-existe', aba);
    await screen.findByRole('heading', { level: 1, name: textos.naoEncontrada.titulo });
    const link = screen.getByRole('link', { name: textos.app.pularParaOConteudo });

    expect(link).toHaveAttribute('href', '#conteudo');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'conteudo');
  });
});

describe('elementos focáveis sempre têm nome', () => {
  const nomeDe = (el: HTMLElement) =>
    (
      el.getAttribute('aria-label') ??
      (el.getAttribute('aria-labelledby')
        ? document.getElementById(el.getAttribute('aria-labelledby')!)?.textContent
        : null) ??
      (el as HTMLInputElement).labels?.[0]?.textContent ??
      el.textContent ??
      ''
    ).trim();
  const focaveis = () =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => !el.hasAttribute('disabled'));

  it('deve_ter_nome_em_todo_focavel_no_painel_e_na_tela_da_prova_e_nenhum_contentor_no_tab', async () => {
    const aba = await abaLogada();
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 3, name: 'Prova fictícia 1' });
    const painel = focaveis();
    expect(painel.length).toBeGreaterThan(3);
    expect(painel.filter((el) => nomeDe(el) === '')).toEqual([]);
    expect(painel.filter((el) => el.matches('div, section, main'))).toEqual([]);

    await usuario().click(
      screen.getByRole('button', { name: textos.provas.iniciarProva('Prova fictícia 1') }),
    );
    await screen.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 1) });
    const prova = focaveis();
    expect(prova.length).toBeGreaterThan(5);
    expect(prova.filter((el) => nomeDe(el) === '')).toEqual([]);
    expect(prova.filter((el) => el.matches('div, section, main'))).toEqual([]);
  });
});
