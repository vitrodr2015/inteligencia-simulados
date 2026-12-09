import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { EstadoDoServico, ServicoDeAtualizacao } from '../pwa/servicoDeAtualizacao';
import { textos } from '../textos';
import {
  criarAba,
  criarGerenciadorDeMentira,
  erroDaApi,
  parDeTokens,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// O aviso "Nova versão disponível" (D287) e a faixa "sem conexão" (D288) na tela inteira, com um serviço de atualização de MENTIRA e o
// msw (qualquer chamada sem handler FALHA o teste). Dados FICTÍCIOS.

const REFRESH = url('/api/v1/auth/refresh');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const LISTA = url('/api/v1/tentativas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const t = textos.pwa.atualizacao;

/** Um serviço de atualização de mentira: o estado é do teste, e `atualizar` e `dispensar` são espiões. */
function criarServicoFalso(inicial: EstadoDoServico = { disponivel: true, dispensada: false }) {
  let estado = inicial;
  const ouvintes = new Set<() => void>();
  const servico = {
    iniciar: vi.fn(),
    estado: () => estado,
    assinar: (ouvinte: () => void) => {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
    dispensar: vi.fn(() => definir({ ...estado, dispensada: true })),
    atualizar: vi.fn(),
  } satisfies ServicoDeAtualizacao;
  function definir(novo: EstadoDoServico) {
    estado = novo;
    act(() => ouvintes.forEach((ouvinte) => ouvinte()));
  }
  return { servico, definir };
}

/** Os locks de mentira do app: `request` entra na fila (como a 5b) e `query` mostra o que está mantido (como o navegador). */
function criarLocksComQuery() {
  const base = criarGerenciadorDeMentira();
  const mantidos: string[] = [];
  return {
    request: base.request.bind(base),
    pedidos: base.pedidos,
    query: async () => ({
      held: mantidos.map((name) => ({ name })),
      pending: [] as { name: string }[],
    }),
    mantidos,
  };
}

function tentativaEmAndamento() {
  return {
    id: ID,
    provaId: uuid(1),
    status: 'EM_ANDAMENTO',
    iniciadaEm: '2026-12-09T12:00:00.000Z',
    prazoEm: '2026-12-09T13:30:00.000Z',
    finalizadaEm: null,
    nota: null,
    tempoRestanteSegundos: 5400,
    questoes: [1, 2].map((n) => ({
      questaoId: uuid(100 + n),
      ordem: n,
      versao: 1,
      enunciado: `Enunciado fictício ${n}`,
      textoApoio: null,
      grupoApoio: null,
      imagemUrl: null,
      alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({ letra, texto: `Opção ${letra}` })),
    })),
    respostas: [],
  };
}

interface Cenario {
  servico?: ServicoDeAtualizacao;
  pendentes?: { n: number | null };
  locks?: ReturnType<typeof criarLocksComQuery>;
  caminho?: string;
}

async function abrir({ servico, pendentes, locks, caminho = '/' }: Cenario = {}) {
  servidor.use(
    http.get(PROVAS, () =>
      HttpResponse.json({
        conteudo: [],
        pagina: 0,
        tamanho: 20,
        totalElementos: 0,
        totalPaginas: 0,
      }),
    ),
    http.get(LISTA, () =>
      HttpResponse.json({
        conteudo: [],
        pagina: 0,
        tamanho: 20,
        totalElementos: 0,
        totalPaginas: 0,
      }),
    ),
    http.get(TENTATIVA, () =>
      caminho.endsWith('/resultado')
        ? erroDaApi(404, 'TENTATIVA_NAO_ENCONTRADA')
        : HttpResponse.json(tentativaEmAndamento() as never),
    ),
  );
  const aba = criarAba(locks ? { gerenciadorDeProva: locks as never } : {});
  // Os tokens destes testes não são JWT, então a conta nunca é identificada na restauração e a contagem real daria sempre 0: a fila
  // pendente entra por um substituto da contagem do gerente (a mesma que o app usa para o logout, D274).
  if (pendentes) aba.gerente.contarPendentesDaConta = async () => pendentes.n;
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  let renovacoes = 0;
  servidor.use(
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
  );
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}>
        <App gerente={aba.gerente} {...(servico ? { servicoDeAtualizacao: servico } : {})} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { aba };
}
const usuario = () => userEvent.setup({ delay: null });
const botao = (nome: string) => screen.findByRole('button', { name: nome });
const aviso = () => screen.queryByText(t.texto);
const espera = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

describe('o aviso de nova versao: onde aparece', () => {
  it.each([
    ['o Painel', '/'],
    ['o historico', '/historico'],
    ['o resultado', `/tentativas/${ID}/resultado`],
  ])(
    'deve aparecer em %s (rota segura) com "Atualizar agora" e "Depois", em um role=status',
    async (_nome, caminho) => {
      const { servico } = criarServicoFalso();
      await abrir({ servico, caminho });

      expect(await screen.findByText(t.texto)).toBeVisible();
      expect(screen.getByText(t.texto).closest('[role="status"]')).not.toBeNull();
      expect(await botao(t.atualizar)).toBeVisible();
      expect(await botao(t.depois)).toBeVisible();
    },
  );

  it('deve NAO aparecer na tela da prova (a rota da tentativa), mesmo com versao nova esperando', async () => {
    const { servico } = criarServicoFalso();
    await abrir({ servico, caminho: `/tentativas/${ID}`, locks: criarLocksComQuery() });

    await screen.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });
    await espera(120);

    expect(aviso()).toBeNull();
    expect(screen.queryByRole('button', { name: t.atualizar })).toBeNull();
  });

  it('deve NAO aparecer quando nao ha versao nova nem quando o servico nao foi iniciado (sem suporte a service worker)', async () => {
    const { servico } = criarServicoFalso({ disponivel: false, dispensada: false });
    await abrir({ servico });

    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    await espera(80);
    expect(aviso()).toBeNull();
  });

  it('deve NAO aparecer com respostas pendentes na fila da conta, mesmo numa rota segura', async () => {
    const { servico } = criarServicoFalso();
    await abrir({ servico, pendentes: { n: 2 } });

    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    await espera(120);

    expect(aviso()).toBeNull();
  });

  it('deve NAO aparecer quando a leitura da fila falha (na duvida, nao atualiza)', async () => {
    const { servico } = criarServicoFalso();
    await abrir({ servico, pendentes: { n: null } });

    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    await espera(120);

    expect(aviso()).toBeNull();
  });

  it('deve NAO aparecer quando OUTRA aba segura a trava da prova (Web Locks)', async () => {
    const { servico } = criarServicoFalso();
    const locks = criarLocksComQuery();
    locks.mantidos.push('prova:conta:tentativa');
    await abrir({ servico, locks });

    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    await espera(120);

    expect(aviso()).toBeNull();
  });

  it('deve aparecer quando a trava e de outro nome (so as travas prova:* contam)', async () => {
    const { servico } = criarServicoFalso();
    const locks = criarLocksComQuery();
    locks.mantidos.push('refresh:conta');
    await abrir({ servico, locks });

    expect(await screen.findByText(t.texto)).toBeVisible();
  });
});

describe('o aviso de nova versao: Depois e o clique', () => {
  it('deve esconder com "Depois" e voltar na proxima checagem, sem roubar o foco', async () => {
    const { servico, definir } = criarServicoFalso();
    await abrir({ servico });
    const u = usuario();
    await screen.findByText(t.texto);

    await u.click(await botao(t.depois));

    expect(servico.dispensar).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(aviso()).toBeNull());
    expect(document.body).toHaveFocus(); // nada foi para o aviso
    definir({ disponivel: true, dispensada: false }); // a próxima checagem traz de volta
    expect(await screen.findByText(t.texto)).toBeVisible();
  });

  it('deve chamar o pedido ao service worker UMA vez no clique quando e seguro', async () => {
    const { servico } = criarServicoFalso();
    await abrir({ servico });
    const u = usuario();

    await u.click(await botao(t.atualizar));

    expect(servico.atualizar).toHaveBeenCalledTimes(1);
  });

  it('deve REAVALIAR no clique: com a fila que ganhou pendentes depois do aviso, o clique nao faz nada e diz por que', async () => {
    const { servico } = criarServicoFalso();
    const pendentes = { n: 0 };
    await abrir({ servico, pendentes });
    const u = usuario();
    await screen.findByText(t.texto);
    pendentes.n = 3; // entre o aviso e o clique

    await u.click(await botao(t.atualizar));

    expect(servico.atualizar).not.toHaveBeenCalled();
    expect(await screen.findByText(t.agoraNao)).toBeVisible();
    expect(screen.getByText(t.agoraNao).closest('[role="status"]')).not.toBeNull();
    await waitFor(() => expect(aviso()).toBeNull()); // o aviso some: agora não é seguro
  });

  it('deve REAVALIAR no clique: com a trava de uma aba em prova que apareceu depois do aviso, o clique nao faz nada', async () => {
    const { servico } = criarServicoFalso();
    const locks = criarLocksComQuery();
    await abrir({ servico, locks });
    const u = usuario();
    await screen.findByText(t.texto);
    locks.mantidos.push('prova:conta:tentativa'); // outra aba começou uma prova

    await u.click(await botao(t.atualizar));

    expect(servico.atualizar).not.toHaveBeenCalled();
    expect(await screen.findByText(t.agoraNao)).toBeVisible();
  });
});

describe('a faixa "sem conexao"', () => {
  const ficarOffline = () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
  };
  const ficarOnline = () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
  };

  it('deve aparecer ao offline com o texto curto fora da prova, em role=status, e sumir ao online', async () => {
    const { servico } = criarServicoFalso({ disponivel: false, dispensada: false });
    await abrir({ servico });
    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    expect(screen.queryByText(textos.pwa.conexao.fora)).toBeNull();

    ficarOffline();
    ficarOffline(); // um segundo evento não duplica a faixa
    const faixa = await screen.findByText(textos.pwa.conexao.fora);

    expect(faixa).toHaveAttribute('role', 'status');
    expect(screen.getAllByText(textos.pwa.conexao.fora)).toHaveLength(1);
    expect(faixa).not.toHaveFocus();
    expect(faixa.contains(document.activeElement)).toBe(false);
    ficarOnline();
    await waitFor(() => expect(screen.queryByText(textos.pwa.conexao.fora)).toBeNull());
  });

  // Troca DELIBERADA da 8a: o texto antigo prometia "guardadas neste aparelho", mas a fila pode cair para a memória (D269), com aviso próprio, e
  // os dois avisos se contradiriam. O texto novo não promete onde as respostas ficam; este teste é mais estrito (o texto exato e sem as palavras).
  it('deve pedir para continuar respondendo na prova, sem prometer onde as respostas ficam guardadas', async () => {
    const { servico } = criarServicoFalso({ disponivel: false, dispensada: false });
    await abrir({ servico, caminho: `/tentativas/${ID}`, locks: criarLocksComQuery() });
    await screen.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });

    ficarOffline();

    const faixa = await screen.findByText(textos.pwa.conexao.foraNaProva);
    expect(faixa).toHaveAttribute('role', 'status');
    expect(faixa).toHaveTextContent(
      'Você está sem conexão. Continue respondendo; enviaremos suas respostas quando a conexão voltar.',
    );
    expect(faixa.textContent).not.toMatch(/guardad|aparelho/i);
    expect(textos.pwa.conexao.fora).toBe('Você está sem conexão.'); // fora da prova, o texto curto de sempre
    expect(screen.queryByText(textos.pwa.conexao.fora)).toBeNull();
    ficarOnline();
    await waitFor(() => expect(screen.queryByText(textos.pwa.conexao.foraNaProva)).toBeNull());
  });

  it('deve nao bloquear nada: os controles da prova seguem habilitados offline', async () => {
    const { servico } = criarServicoFalso({ disponivel: false, dispensada: false });
    await abrir({ servico, caminho: `/tentativas/${ID}`, locks: criarLocksComQuery() });
    await screen.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });

    ficarOffline();
    await screen.findByText(textos.pwa.conexao.foraNaProva);

    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeEnabled();
    ficarOnline();
  });
});
