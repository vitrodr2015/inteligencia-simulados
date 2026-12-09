import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { ProvedorDeAutenticacao } from '../auth/ContextoDeAutenticacao';
import { usePosseDaProva } from '../tentativa/usePosseDaProva';
import { criarArmazenamentoDaFila, type ArmazenamentoDaFila } from '../fila/armazenamentoDaFila';
import { criarCanal } from '../sessao/canal';
import { abrirBanco } from '../sessao/armazenamento';
import { nomeDoLockDaProva } from '../sessao/posseDaProva';
import { textos } from '../textos';
import {
  criarAba,
  criarLocksFalsos,
  parDeTokens,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// UMA aba por prova na tela (fatia 5b, D270): duas "abas" = duas árvores do app no mesmo documento, sobre o MESMO banco falso e os
// MESMOS locks falsos. Dados FICTÍCIOS.

const REFRESH = url('/api/v1/auth/refresh');
const ME = url('/api/v1/me');
const LOGOUT = url('/api/v1/auth/logout');
const PROVAS = url('/api/v1/provas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const RESPOSTA = url('/api/v1/tentativas/:id/respostas/:questaoId');
const FINALIZAR = url('/api/v1/tentativas/:id/finalizar');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const Q1 = uuid(101);
const CONTA = USUARIO_FICTICIO.id;
const NOME_DO_LOCK = nomeDoLockDaProva(CONTA, ID);
const AGORA = 1_700_000_000_000;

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

function criarServidor() {
  const estado = {
    gets: 0,
    puts: [] as string[],
    finalizacoes: 0,
    status: 'EM_ANDAMENTO',
    tentativa() {
      return {
        id: ID,
        provaId: uuid(1),
        status: estado.status,
        iniciadaEm: '2026-12-07T12:00:00.000Z',
        prazoEm: '2026-12-07T13:30:00.000Z',
        finalizadaEm: null,
        nota: null,
        tempoRestanteSegundos: estado.status === 'EM_ANDAMENTO' ? 5400 : null,
        questoes: [questao(1), questao(2)],
        respostas: [] as { questaoId: string; alternativa: string | null; tempoGastoMs: null }[],
      };
    },
  };
  servidor.use(
    http.get(TENTATIVA, () => {
      estado.gets++;
      return HttpResponse.json(estado.tentativa());
    }),
    http.put(RESPOSTA, async ({ request, params }) => {
      const corpo = await request.text();
      estado.puts.push(`${String(params.questaoId)}:${corpo}`);
      const { alternativa } = JSON.parse(corpo) as { alternativa: string | null };
      return HttpResponse.json({
        questaoId: String(params.questaoId),
        alternativa,
        tempoGastoMs: null,
      });
    }),
    http.post(FINALIZAR, () => {
      estado.finalizacoes++;
      estado.status = 'FINALIZADA';
      return HttpResponse.json({
        id: ID,
        status: 'FINALIZADA',
        finalizadaEm: '2026-12-08T12:10:00.000Z',
        nota: 1,
        total: 2,
        acertos: 1,
        erros: 0,
        emBranco: 1,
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

/** Uma aba logada: as dependências da fila e dos locks são as pedidas. */
async function abaLogada(opcoes: Parameters<typeof criarAba>[0] = {}) {
  const aba = criarAba({ banco: 'banco-5b', ...opcoes });
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  return aba;
}

let renovacoes = 0;
function mocksDaSessao() {
  servidor.use(
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
    http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
  );
}

function renderizar(aba: ReturnType<typeof criarAba>, opcoes: { estrito?: boolean } = {}) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const arvore = (
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[`/tentativas/${ID}`]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const resultado = render(opcoes.estrito ? <StrictMode>{arvore}</StrictMode> : arvore);
  return { ...resultado, na: within(resultado.container) };
}

/** Um armazenamento da fila que ESPIA: registra qualquer acesso (ler, gravar ou descartar). */
function armazenamentoEspiao(nomeDoBanco: string) {
  const base = criarArmazenamentoDaFila(abrirBanco(nomeDoBanco));
  const acessos: string[] = [];
  const espiao: ArmazenamentoDaFila = {
    ...base,
    carregar: (...args) => {
      acessos.push('carregar');
      return base.carregar(...args);
    },
    gravarLote: (...args) => {
      acessos.push('gravarLote');
      return base.gravarLote(...args);
    },
    descartarTentativa: (...args) => {
      acessos.push('descartarTentativa');
      return base.descartarTentativa(...args);
    },
  };
  return { espiao, acessos };
}

const esperar = (ms: number) =>
  act(async () => {
    await new Promise((resolver) => setTimeout(resolver, ms));
  });

describe('a segunda aba da mesma prova', () => {
  it('deve mostrar o texto EXATO e o link, e NÃO ler o disco, NÃO fazer GET, NÃO montar contador e NÃO enviar nada', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const locks = criarLocksFalsos();
    const primeira = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await primeira.na.findByRole('heading', {
      level: 2,
      name: textos.tentativa.tituloDaQuestao(1, 2),
    });
    const getsDaPrimeira = s.gets;
    expect(locks.donos()).toEqual([NOME_DO_LOCK]);

    const { espiao, acessos } = armazenamentoEspiao('banco-5b');
    const segunda = renderizar(
      await abaLogada({ gerenciadorDeProva: locks, armazenamentoDaFila: espiao }),
    );
    const aviso = await segunda.na.findByText(textos.tentativa.outraAba.aviso);

    expect(textos.tentativa.outraAba.aviso).toBe(
      'Esta prova já está aberta em outra aba ou janela. Feche a outra para continuar aqui.',
    );
    expect(aviso).toHaveAttribute('role', 'status');
    expect(segunda.na.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
      'href',
      '/',
    );
    await esperar(80);
    expect(s.gets).toBe(getsDaPrimeira); // nenhum GET da segunda aba
    expect(acessos).toEqual([]); // nem leu nem gravou o disco (fila e marcas)
    expect(segunda.na.queryByRole('timer')).toBeNull(); // sem contador (e sem fim do tempo)
    expect(segunda.na.queryAllByRole('radio')).toHaveLength(0);
    expect(s.puts).toEqual([]); // nada enviado
  });

  it('deve ASSUMIR sozinha quando a primeira sai: carrega do disco, faz o GET, anuncia e põe o foco no título', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const locks = criarLocksFalsos();
    const abaUm = await abaLogada({ gerenciadorDeProva: locks });
    const primeira = renderizar(abaUm);
    await primeira.na.findByRole('heading', {
      level: 2,
      name: textos.tentativa.tituloDaQuestao(1, 2),
    });
    // uma resposta que ficou pendente no disco (depois de a primeira aba carregar: senão ela mesma a enviaria)
    await abaUm.armazenamentoDaFila.gravarLote([
      {
        tipo: 'gravar',
        registro: {
          contaId: CONTA,
          tentativaId: ID,
          questaoId: Q1,
          alternativa: 'C',
          sequencia: 4,
          estado: 'pendente',
          atualizadoEm: AGORA,
          validaAte: AGORA + 3_600_000,
        },
      },
    ]);
    const segunda = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await segunda.na.findByText(textos.tentativa.outraAba.aviso);
    const getsAntes = s.gets;
    s.puts.length = 0;

    primeira.unmount(); // a primeira aba fecha

    expect(
      await segunda.na.findByRole('heading', {
        level: 2,
        name: textos.tentativa.tituloDaQuestao(1, 2),
      }),
    ).toBeVisible();
    expect(segunda.na.getByText(textos.tentativa.outraAba.assumiu)).toHaveAttribute(
      'role',
      'status',
    );
    expect(textos.tentativa.outraAba.assumiu).toBe('Esta aba assumiu a prova');
    expect(segunda.na.queryByText(textos.tentativa.outraAba.aviso)).toBeNull();
    expect(s.gets).toBeGreaterThan(getsAntes); // o GET de uma montagem nova
    await waitFor(() => expect(s.puts).toContain(`${Q1}:{"alternativa":"C"}`)); // o pendente do disco foi retomado
    expect(segunda.na.getByRole('radio', { name: /^C\) / })).toBeChecked();
    // TROCADO NA 5c (decisão 1 da 5b): enquanto carrega o foco está no h1; DEPOIS de carregar vai UMA vez para o título da questão.
    await waitFor(() =>
      expect(
        segunda.na.getByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) }),
      ).toHaveFocus(),
    ); // o foco vem de um efeito depois de carregar
    expect(locks.donos()).toEqual([NOME_DO_LOCK]); // a segunda é a dona agora
  });

  it('deve a TELA FINAL soltar o lock: a segunda aba que esperava passa a ver "Esta tentativa já terminou"', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const locks = criarLocksFalsos();
    const primeira = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await primeira.na.findByRole('heading', {
      level: 2,
      name: textos.tentativa.tituloDaQuestao(1, 2),
    });
    const segunda = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await segunda.na.findByText(textos.tentativa.outraAba.aviso);

    fireEvent.click(
      primeira.na.getAllByRole('button', {
        name: textos.tentativa.finalizar.botao,
      })[0] as HTMLElement,
    );
    const confirmar = await primeira.na.findByRole('button', {
      name: textos.tentativa.finalizar.confirmar,
    });
    await waitFor(() => expect(confirmar).toBeEnabled()); // a conferência com o servidor acaba primeiro
    fireEvent.click(confirmar);
    await primeira.na.findByRole('heading', {
      level: 1,
      name: textos.tentativa.final.tituloFinalizada,
    });

    expect(s.finalizacoes).toBe(1);
    expect(await segunda.na.findByText(textos.tentativa.encerrada)).toBeInTheDocument();
    expect(segunda.na.queryByText(textos.tentativa.outraAba.aviso)).toBeNull();
    expect(segunda.na.queryAllByRole('radio')).toHaveLength(0);
    expect(locks.naFila()).toEqual([]);
  });
});

describe('quando o lock é solto', () => {
  it('deve soltar ao desmontar a tela', async () => {
    mocksDaSessao();
    criarServidor();
    const locks = criarLocksFalsos();
    const tela = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await tela.na.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });
    expect(locks.donos()).toEqual([NOME_DO_LOCK]);

    tela.unmount();
    await esperar(20);

    expect(locks.donos()).toEqual([]);
    expect(locks.naFila()).toEqual([]);
  });

  it('deve soltar no logout', async () => {
    mocksDaSessao();
    criarServidor();
    const locks = criarLocksFalsos();
    const aba = await abaLogada({ gerenciadorDeProva: locks });
    const tela = renderizar(aba);
    await tela.na.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });

    await act(async () => {
      await aba.gerente.sair();
    });
    await esperar(20);

    expect(locks.donos()).toEqual([]);
  });

  it('deve soltar na perda de sessão (outra aba perdeu a sessão)', async () => {
    mocksDaSessao();
    criarServidor();
    const locks = criarLocksFalsos();
    const aba = await abaLogada({ gerenciadorDeProva: locks, canal: 'canal-perda-5b' });
    const tela = renderizar(aba);
    await tela.na.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });
    const deOutraAba = criarCanal('canal-perda-5b');

    await act(async () => {
      deOutraAba.emitir({ tipo: 'perdida' });
      await new Promise((resolver) => setTimeout(resolver, 30));
    });

    expect(locks.donos()).toEqual([]);
    deOutraAba.fechar();
  });

  it('deve soltar ao trocar de conta (outra conta entrou neste navegador)', async () => {
    mocksDaSessao();
    criarServidor();
    const locks = criarLocksFalsos();
    const aba = await abaLogada({ gerenciadorDeProva: locks, canal: 'canal-troca-5b' });
    const tela = renderizar(aba);
    await tela.na.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });
    const deOutraAba = criarCanal('canal-troca-5b');

    await act(async () => {
      deOutraAba.emitir({ tipo: 'entrou', contaId: 'outra-conta-qualquer' });
      await new Promise((resolver) => setTimeout(resolver, 30));
    });

    expect(locks.donos()).toEqual([]);
    deOutraAba.fechar();
  });

  it('NÃO deve vazar nem duplicar lock sob o StrictMode (montar, desmontar, montar)', async () => {
    mocksDaSessao();
    criarServidor();
    const locks = criarLocksFalsos();
    const primeira = renderizar(await abaLogada({ gerenciadorDeProva: locks }), { estrito: true });
    await primeira.na.findByRole('heading', {
      level: 2,
      name: textos.tentativa.tituloDaQuestao(1, 2),
    });

    expect(locks.donos()).toEqual([NOME_DO_LOCK]);
    expect(locks.naFila()).toEqual([]); // nenhum pedido duplicado esperando
    const segunda = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await segunda.na.findByText(textos.tentativa.outraAba.aviso);
    expect(locks.naFila()).toEqual([NOME_DO_LOCK]); // só a segunda espera

    primeira.unmount();
    segunda.unmount();
    await esperar(30);

    expect(locks.donos()).toEqual([]);
    expect(locks.naFila()).toEqual([]);
  });
});

describe('sem Web Locks', () => {
  it('deve a prova funcionar como na 5a, sem proteção e SEM aviso para o aluno (duas abas, as duas donas)', async () => {
    mocksDaSessao();
    criarServidor();
    const um = renderizar(await abaLogada());
    const dois = renderizar(await abaLogada());

    await um.na.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });
    await dois.na.findByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(1, 2) });

    for (const tela of [um, dois]) {
      expect(tela.na.queryByText(textos.tentativa.outraAba.aviso)).toBeNull();
      expect(tela.na.queryByText(textos.tentativa.outraAba.assumiu)).toBeNull();
    }
  });
});

// O hook SOZINHO, com a tela ainda montada: nas telas reais o fim da sessão também desmonta a rota, então só aqui se prova que o
// `aoEncerrar` do hook solta o lock por conta própria (logout, perda de sessão, outra conta) e que trocar de conta troca o lock.
function Sonda({ conta, tentativa }: { conta: string; tentativa: string }) {
  const posse = usePosseDaProva(conta, tentativa);
  return <p data-testid="posse">{posse.estado()}</p>;
}

function renderizarSonda(aba: ReturnType<typeof criarAba>, conta: string, tentativa: string) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const arvore = (c: string) => (
    <QueryClientProvider client={consultas}>
      <ProvedorDeAutenticacao gerente={aba.gerente}>
        <Sonda conta={c} tentativa={tentativa} />
      </ProvedorDeAutenticacao>
    </QueryClientProvider>
  );
  const resultado = render(arvore(conta));
  return { ...resultado, trocarDeConta: (c: string) => resultado.rerender(arvore(c)) };
}

describe('o hook da posse ligado à sessão (a tela continua montada)', () => {
  it.each([
    ['logout', (aba: ReturnType<typeof criarAba>) => aba.gerente.sair()],
    [
      'perda de sessão',
      async () => {
        const canal = criarCanal('canal-hook-5b');
        canal.emitir({ tipo: 'perdida' });
        await new Promise((resolver) => setTimeout(resolver, 30));
        canal.fechar();
      },
    ],
    [
      'outra conta entrou',
      async () => {
        const canal = criarCanal('canal-hook-5b');
        canal.emitir({ tipo: 'entrou', contaId: 'outra-conta-qualquer' });
        await new Promise((resolver) => setTimeout(resolver, 30));
        canal.fechar();
      },
    ],
  ])('deve soltar o lock no/na %s, sem esperar a tela desmontar', async (_nome, provocar) => {
    mocksDaSessao();
    const locks = criarLocksFalsos();
    const aba = await abaLogada({ gerenciadorDeProva: locks, canal: 'canal-hook-5b' });
    const sonda = renderizarSonda(aba, CONTA, ID);
    await waitFor(() => expect(sonda.getByTestId('posse')).toHaveTextContent('dona'));
    expect(locks.donos()).toEqual([NOME_DO_LOCK]);
    await waitFor(() => expect(aba.gerente.contaAtual()).toBe(CONTA)); // a conta da aba já foi identificada

    await act(async () => {
      await provocar(aba);
    });

    await waitFor(() => expect(locks.donos()).toEqual([]));
    expect(sonda.getByTestId('posse')).toHaveTextContent('liberada'); // a tela segue montada
  });

  it('deve trocar de conta trocar o lock: solta o antigo e pede o novo', async () => {
    mocksDaSessao();
    const locks = criarLocksFalsos();
    const aba = await abaLogada({ gerenciadorDeProva: locks });
    const sonda = renderizarSonda(aba, 'conta-um', ID);
    await waitFor(() => expect(locks.donos()).toEqual([nomeDoLockDaProva('conta-um', ID)]));

    sonda.trocarDeConta('conta-dois');

    await waitFor(() => expect(locks.donos()).toEqual([nomeDoLockDaProva('conta-dois', ID)]));
    expect(locks.naFila()).toEqual([]);
  });

  it('NÃO deve pedir lock nenhum sem conta conhecida (sessão perdida)', async () => {
    mocksDaSessao();
    const locks = criarLocksFalsos();
    const aba = await abaLogada({ gerenciadorDeProva: locks });
    renderizarSonda(aba, '', ID);
    await esperar(50);

    expect(locks.historico()).toEqual([]);
    expect(locks.donos()).toEqual([]);
  });
});
