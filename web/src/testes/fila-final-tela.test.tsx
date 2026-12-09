import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import {
  criarArmazenamentoDaFila,
  type ArmazenamentoDaFila,
  type RegistroDaFila,
} from '../fila/armazenamentoDaFila';
import { abrirBanco } from '../sessao/armazenamento';
import { criarCanal } from '../sessao/canal';
import { textos } from '../textos';
import {
  criarAba,
  criarLocksFalsos,
  EMAIL_FICTICIO,
  parDeTokens,
  SENHA_FICTICIA,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// A fila offline COMPLETA na tela (fatia 5c): sair da tela final, reabrir encerrada, logout com pergunta, outra conta, abertura do
// app, foco e títulos da 5b e os eventos de rede. Dados FICTÍCIOS.

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
const ME = url('/api/v1/me');
const LOGOUT = url('/api/v1/auth/logout');
const PROVAS = url('/api/v1/provas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const RESPOSTA = url('/api/v1/tentativas/:id/respostas/:questaoId');
const FINALIZAR = url('/api/v1/tentativas/:id/finalizar');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const Q1 = uuid(101);
const Q2 = uuid(102);
const CONTA = USUARIO_FICTICIO.id;
const OUTRA_CONTA = '22222222-2222-4222-8222-222222222222';
const AGORA = 1_700_000_000_000; // o `relogio.agora` das abas de teste
const VALE = AGORA + 3_600_000;
const BANCO = 'banco-5c';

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
    status: 'EM_ANDAMENTO',
    atrasoDoGet: 0,
    puts: [] as string[],
    logouts: 0,
    aoPut: null as ((n: number) => Response | Promise<Response>) | null,
  };
  servidor.use(
    http.get(TENTATIVA, async () => {
      estado.gets++;
      if (estado.atrasoDoGet > 0) await delay(estado.atrasoDoGet);
      return HttpResponse.json({
        id: ID,
        provaId: uuid(1),
        status: estado.status,
        iniciadaEm: '2026-12-07T12:00:00.000Z',
        prazoEm: '2026-12-07T13:30:00.000Z',
        finalizadaEm: null,
        nota: null,
        tempoRestanteSegundos: estado.status === 'EM_ANDAMENTO' ? 5400 : null,
        questoes: [questao(1), questao(2)],
        respostas: [],
      });
    }),
    http.put(RESPOSTA, async ({ request, params }) => {
      const corpo = await request.text();
      estado.puts.push(`${String(params.questaoId)}:${corpo}`);
      if (estado.aoPut) return estado.aoPut(estado.puts.length);
      const { alternativa } = JSON.parse(corpo) as { alternativa: string | null };
      return HttpResponse.json({
        questaoId: String(params.questaoId),
        alternativa,
        tempoGastoMs: null,
      });
    }),
    http.post(FINALIZAR, () => {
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
    http.post(LOGOUT, () => {
      estado.logouts++;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return estado;
}

let renovacoes = 0;
function mocksDaSessao(usuario: { id: string } = USUARIO_FICTICIO) {
  servidor.use(
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.post(SIGNIN, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.get(ME, () => HttpResponse.json({ ...USUARIO_FICTICIO, ...usuario })),
  );
}

async function abaLogada(opcoes: Parameters<typeof criarAba>[0] = {}) {
  const aba = criarAba({ banco: BANCO, ...opcoes });
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  return aba;
}

function renderizar(
  aba: ReturnType<typeof criarAba>,
  opcoes: { estrito?: boolean; caminho?: string } = {},
) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const arvore = (
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[opcoes.caminho ?? `/tentativas/${ID}`]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const resultado = render(opcoes.estrito ? <StrictMode>{arvore}</StrictMode> : arvore);
  return { ...resultado, na: within(resultado.container) };
}

const registro = (
  questaoId: string,
  alternativa: string | null,
  extra: Partial<RegistroDaFila> = {},
): RegistroDaFila => ({
  contaId: CONTA,
  tentativaId: ID,
  questaoId,
  alternativa,
  sequencia: 3,
  estado: 'pendente',
  atualizadoEm: AGORA,
  validaAte: VALE,
  ...extra,
});
const gravar = (arm: ArmazenamentoDaFila, ...registros: RegistroDaFila[]) =>
  arm.gravarLote(registros.map((r) => ({ tipo: 'gravar' as const, registro: r })));
const doDisco = (arm: ArmazenamentoDaFila, conta = CONTA) => arm.carregar(conta, ID, AGORA);
const esperar = (ms: number) =>
  act(async () => {
    await new Promise((resolver) => setTimeout(resolver, ms));
  });
const tituloDaQuestao = (n: number) => ({
  level: 2 as const,
  name: textos.tentativa.tituloDaQuestao(n, 2),
});

function espiao(nomeDoBanco: string) {
  const base = criarArmazenamentoDaFila(abrirBanco(nomeDoBanco));
  const chamadas: string[] = [];
  const armazenamento: ArmazenamentoDaFila = {
    ...base,
    carregar: (conta, ...resto) => {
      chamadas.push(`carregar:${conta}`);
      return base.carregar(conta, ...resto);
    },
    apagarDeOutrasContas: (conta) => {
      chamadas.push(`apagarDeOutrasContas:${conta}`);
      return base.apagarDeOutrasContas(conta);
    },
    apagarDaConta: (conta) => {
      chamadas.push(`apagarDaConta:${conta}`);
      return base.apagarDaConta(conta);
    },
    limparNaAbertura: (...args) => {
      chamadas.push('limparNaAbertura');
      return base.limparNaAbertura(...args);
    },
    gravarLote: (...args) => {
      chamadas.push('gravarLote');
      return base.gravarLote(...args);
    },
    descartarTentativa: (...args) => {
      chamadas.push('descartarTentativa');
      return base.descartarTentativa(...args);
    },
  };
  return { armazenamento, chamadas, base };
}

async function terminarPelaTela(tela: ReturnType<typeof renderizar>) {
  await tela.na.findByRole('heading', tituloDaQuestao(1));
  fireEvent.click(
    tela.na.getAllByRole('button', { name: textos.tentativa.finalizar.botao })[0] as HTMLElement,
  );
  const confirmar = await tela.na.findByRole('button', {
    name: textos.tentativa.finalizar.confirmar,
  });
  await waitFor(() => expect(confirmar).toBeEnabled());
  fireEvent.click(confirmar);
  await tela.na.findByRole('heading', { level: 1, name: textos.tentativa.final.tituloFinalizada });
}

describe('sair da tela final apaga a fila da tentativa (D273)', () => {
  async function prepararNaoContadaEMarcas(aba: ReturnType<typeof criarAba>) {
    await gravar(aba.armazenamentoDaFila, registro(Q2, 'C', { estado: 'naoContada' }));
    await aba.armazenamentoDaFila.gravarLote([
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
  }

  it('NÃO deve apagar ao MONTAR a tela final, nem sob o StrictMode (monta, desmonta e monta de novo)', async () => {
    mocksDaSessao();
    criarServidor();
    const aba = await abaLogada();
    await prepararNaoContadaEMarcas(aba);
    const tela = renderizar(aba, { estrito: true });

    await terminarPelaTela(tela);
    await esperar(150); // dá tempo de um apagamento indevido acontecer

    const carga = await doDisco(aba.armazenamentoDaFila);
    expect(carga.naoContadas).toHaveLength(1);
    expect(carga.marcas).toEqual([Q1]);
  });

  it('deve apagar ao clicar em "Voltar para as provas" (saída real da tela final)', async () => {
    mocksDaSessao();
    criarServidor();
    const aba = await abaLogada();
    await prepararNaoContadaEMarcas(aba);
    const tela = renderizar(aba, { estrito: true });
    await terminarPelaTela(tela);
    await esperar(50);
    expect((await doDisco(aba.armazenamentoDaFila)).naoContadas).toHaveLength(1);

    fireEvent.click(tela.na.getByRole('link', { name: textos.tentativa.voltar }));

    await waitFor(async () =>
      expect(await doDisco(aba.armazenamentoDaFila)).toEqual({
        pendentes: [],
        naoContadas: [],
        marcas: [],
      }),
    );
  });

  it('deve apagar também quando a rota sai (desmontar a tela)', async () => {
    mocksDaSessao();
    criarServidor();
    const aba = await abaLogada();
    await prepararNaoContadaEMarcas(aba);
    const tela = renderizar(aba);
    await terminarPelaTela(tela);

    tela.unmount();

    await waitFor(async () =>
      expect(await doDisco(aba.armazenamentoDaFila)).toEqual({
        pendentes: [],
        naoContadas: [],
        marcas: [],
      }),
    );
  });

  it('NÃO deve a SEGUNDA aba (que não é dona) apagar a fila de uma tentativa que outra aba segura', async () => {
    mocksDaSessao();
    criarServidor();
    const locks = criarLocksFalsos();
    const primeira = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await primeira.na.findByRole('heading', tituloDaQuestao(1));
    const base = criarArmazenamentoDaFila(abrirBanco(BANCO));
    await gravar(base, registro(Q2, 'C'));
    const { armazenamento, chamadas } = espiao(BANCO);
    const segunda = renderizar(
      await abaLogada({ gerenciadorDeProva: locks, armazenamentoDaFila: armazenamento }),
    );
    await segunda.na.findByText(textos.tentativa.outraAba.aviso);

    await esperar(100);
    segunda.unmount(); // a segunda aba sai: não pode apagar nada

    await esperar(50);
    // a limpeza GLOBAL da abertura (vencido e conta diferente) é permitida; nada de uma tentativa: nem ler, nem gravar, nem descartar
    expect(chamadas.filter((c) => c !== 'limparNaAbertura')).toEqual([]);
    expect((await doDisco(base)).pendentes).toHaveLength(1);
  });
});

describe('reabrir uma tentativa que o servidor já encerrou (D273)', () => {
  it('deve dizer UMA vez quantas respostas não foram enviadas a tempo, com os números em ordem, e limpar o disco', async () => {
    mocksDaSessao();
    const s = criarServidor();
    s.status = 'FINALIZADA';
    const aba = await abaLogada();
    await gravar(
      aba.armazenamentoDaFila,
      registro(Q2, 'B'),
      registro(Q1, null, { estado: 'naoContada' }),
    );

    const tela = renderizar(aba);

    const mensagem = await tela.na.findByText(textos.tentativa.naoEnviadas([1, 2]));
    expect(mensagem.textContent).toBe(
      '2 respostas não foram enviadas a tempo e não foram contadas (questões 1 e 2).',
    );
    expect(tela.na.getByText(textos.tentativa.encerrada)).toBeInTheDocument();
    expect(tela.na.getAllByText(/não foram enviadas a tempo/)).toHaveLength(1); // uma vez por abertura
    expect(s.puts).toEqual([]);
    await waitFor(async () =>
      expect(await doDisco(aba.armazenamentoDaFila)).toEqual({
        pendentes: [],
        naoContadas: [],
        marcas: [],
      }),
    );
  });

  it('deve usar o singular com UMA resposta', async () => {
    mocksDaSessao();
    const s = criarServidor();
    s.status = 'EXPIRADA';
    const aba = await abaLogada();
    await gravar(aba.armazenamentoDaFila, registro(Q2, 'B'));

    const tela = renderizar(aba);

    expect((await tela.na.findByText(/não foi enviada a tempo/)).textContent).toBe(
      '1 resposta não foi enviada a tempo e não foi contada (questão 2).',
    );
  });

  it('NÃO deve mostrar mensagem nenhuma quando não havia nada pendente (N = 0)', async () => {
    mocksDaSessao();
    const s = criarServidor();
    s.status = 'FINALIZADA';
    const tela = renderizar(await abaLogada());

    await tela.na.findByText(textos.tentativa.encerrada);
    await esperar(50);

    expect(tela.na.queryByText(/não foram? enviadas? a tempo/)).toBeNull();
  });
});

describe('logout com respostas não enviadas (D274)', () => {
  async function painel(aba: ReturnType<typeof criarAba>) {
    const tela = renderizar(aba, { caminho: '/' });
    await tela.na.findByRole('button', { name: textos.painel.sair });
    return tela;
  }
  const pergunta = (n: number) => textos.painel.sairComPendentes.pergunta(n);

  it('deve PERGUNTAR (e não deslogar) com pendentes de várias tentativas; só as `pendente` da conta contam', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const aba = await abaLogada();
    await gravar(
      aba.armazenamentoDaFila,
      registro(Q1, 'A'),
      registro(Q2, 'B'),
      registro(Q1, 'C', { tentativaId: uuid(8) }), // outra tentativa da mesma conta
      registro(Q2, 'D', { estado: 'naoContada', tentativaId: uuid(9) }), // não conta
    );
    const tela = await painel(aba);
    await gravar(aba.armazenamentoDaFila, registro(Q1, 'E', { contaId: OUTRA_CONTA })); // outra conta (depois da limpeza da abertura): não conta

    fireEvent.click(tela.na.getByRole('button', { name: textos.painel.sair }));

    expect(await tela.na.findByText(pergunta(3))).toBeInTheDocument();
    expect(textos.painel.sairComPendentes.pergunta(3)).toBe(
      'Você tem 3 respostas ainda não enviadas. Se sair agora, elas serão perdidas.',
    );
    expect(s.logouts).toBe(0);
    expect(aba.gerente.temAccess()).toBe(true);
    expect(await aba.armazenamentoDaFila.contarPendentesDaConta(CONTA)).toBe(3); // nada apagado
  });

  it('deve "Voltar" não apagar nada nem deslogar', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const aba = await abaLogada();
    await gravar(aba.armazenamentoDaFila, registro(Q1, 'A'));
    const tela = await painel(aba);
    fireEvent.click(tela.na.getByRole('button', { name: textos.painel.sair }));
    await tela.na.findByText(pergunta(1));

    fireEvent.click(tela.na.getByRole('button', { name: textos.painel.sairComPendentes.voltar }));

    expect(tela.na.queryByText(pergunta(1))).toBeNull();
    expect(tela.na.getByRole('button', { name: textos.painel.sair })).toBeInTheDocument();
    expect(s.logouts).toBe(0);
    expect(await aba.armazenamentoDaFila.contarPendentesDaConta(CONTA)).toBe(1);
  });

  it('deve "Sair e perder" apagar a conta INTEIRA (todas as tentativas) e só então deslogar', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const aba = await abaLogada();
    await gravar(
      aba.armazenamentoDaFila,
      registro(Q1, 'A'),
      registro(Q1, 'C', { tentativaId: uuid(8) }),
    );
    const tela = await painel(aba);
    await gravar(aba.armazenamentoDaFila, registro(Q1, 'E', { contaId: OUTRA_CONTA })); // depois da limpeza da abertura
    fireEvent.click(tela.na.getByRole('button', { name: textos.painel.sair }));
    await tela.na.findByText(pergunta(2));

    // TROCADO NA D276: o botão passou de "Sair e perder" para "Sair e perder as respostas" (texto mais explícito, mesmo comportamento);
    // o teste agora procura o texto por extenso, não só a constante.
    expect(textos.painel.sairComPendentes.sairEPerder).toBe('Sair e perder as respostas');
    fireEvent.click(tela.na.getByRole('button', { name: 'Sair e perder as respostas' }));

    await tela.na.findByRole('heading', { level: 1, name: textos.entrar.titulo });
    expect(s.logouts).toBe(1);
    expect(await aba.armazenamentoDaFila.contarPendentesDaConta(CONTA)).toBe(0);
    expect((await aba.armazenamentoDaFila.carregar(CONTA, uuid(8), AGORA)).pendentes).toEqual([]);
    expect(await aba.armazenamentoDaFila.contarPendentesDaConta(OUTRA_CONTA)).toBe(1); // a de outra conta não é desta
  });

  it('deve SEM pendentes deslogar sem perguntar e apagar as marcas da conta', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const aba = await abaLogada();
    await aba.armazenamentoDaFila.gravarLote([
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
    const tela = await painel(aba);

    fireEvent.click(tela.na.getByRole('button', { name: textos.painel.sair }));

    await tela.na.findByRole('heading', { level: 1, name: textos.entrar.titulo });
    expect(s.logouts).toBe(1);
    expect(tela.na.queryByText(/ainda não enviadas?/)).toBeNull();
    expect((await doDisco(aba.armazenamentoDaFila)).marcas).toEqual([]);
  });

  it('NÃO deve bloquear o logout quando a LEITURA do disco falha', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const base = criarArmazenamentoDaFila(abrirBanco(BANCO));
    const aba = await abaLogada({
      armazenamentoDaFila: {
        ...base,
        contarPendentesDaConta: () => Promise.reject(new Error('disco com defeito')),
        apagarDaConta: () => Promise.reject(new Error('disco com defeito')),
      },
    });
    const tela = await painel(aba);

    fireEvent.click(tela.na.getByRole('button', { name: textos.painel.sair }));

    await tela.na.findByRole('heading', { level: 1, name: textos.entrar.titulo });
    expect(s.logouts).toBe(1);
  });

  it('NÃO deve perguntar nada quando o logout veio de OUTRA aba (quem fez o logout já decidiu)', async () => {
    mocksDaSessao();
    criarServidor();
    const aba = await abaLogada({ canal: 'canal-logout-5c' });
    await gravar(aba.armazenamentoDaFila, registro(Q1, 'A'));
    const tela = await painel(aba);
    const deOutraAba = criarCanal('canal-logout-5c');

    await act(async () => {
      deOutraAba.emitir({ tipo: 'encerrada' });
      await new Promise((resolver) => setTimeout(resolver, 50));
    });

    await tela.na.findByRole('heading', { level: 1, name: textos.entrar.titulo });
    expect(tela.na.queryByText(/ainda não enviadas?/)).toBeNull();
    expect(await aba.armazenamentoDaFila.contarPendentesDaConta(CONTA)).toBe(1); // a outra aba decide o que apagar
    deOutraAba.fechar();
  });
});

describe('outra conta entra e perda de sessão (D274)', () => {
  it('deve apagar a fila das OUTRAS contas ANTES de qualquer leitura da nova conta, e a nova nunca ler nem enviar o que era da anterior', async () => {
    mocksDaSessao({ id: OUTRA_CONTA });
    const s = criarServidor();
    const { armazenamento, chamadas, base } = espiao(BANCO);
    const aba = criarAba({ banco: BANCO, armazenamentoDaFila: armazenamento });
    await gravar(base, registro(Q1, 'A'), registro(Q2, 'B'));

    await aba.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA); // entra a conta B (o GET /me diz OUTRA_CONTA)

    expect(chamadas[0]).toBe(`apagarDeOutrasContas:${OUTRA_CONTA}`);
    expect(chamadas.filter((c) => c.startsWith('carregar'))).toEqual([]); // nenhuma leitura antes
    expect(await base.contarPendentesDaConta(CONTA)).toBe(0);
    const tela = renderizar(aba);
    await tela.na.findByRole('heading', tituloDaQuestao(1));
    await esperar(80);
    expect(chamadas.indexOf(`apagarDeOutrasContas:${OUTRA_CONTA}`)).toBeLessThan(
      chamadas.findIndex((c) => c.startsWith('carregar')),
    );
    expect(s.puts).toEqual([]); // nada da conta anterior foi enviado
    expect(tela.na.queryByRole('radio', { checked: true })).toBeNull();
  });

  it('NÃO deve a perda de sessão por expiração apagar, e o MESMO aluno entrar de novo e retomar', async () => {
    mocksDaSessao();
    criarServidor();
    const aba = await abaLogada({ canal: 'canal-perda-5c' });
    await gravar(aba.armazenamentoDaFila, registro(Q1, 'A'));
    const tela = renderizar(aba, { caminho: '/' });
    await tela.na.findByRole('button', { name: textos.painel.sair });
    await waitFor(() => expect(aba.gerente.contaAtual()).toBe(CONTA));
    const deOutraAba = criarCanal('canal-perda-5c');

    await act(async () => {
      deOutraAba.emitir({ tipo: 'perdida' });
      await new Promise((resolver) => setTimeout(resolver, 50));
    });
    await tela.na.findByRole('heading', { level: 1, name: textos.entrar.titulo });
    expect(await aba.armazenamentoDaFila.contarPendentesDaConta(CONTA)).toBe(1); // NÃO apagou

    await aba.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA); // o mesmo aluno volta

    expect(await aba.armazenamentoDaFila.contarPendentesDaConta(CONTA)).toBe(1); // e retoma
    deOutraAba.fechar();
  });
});

describe('limpeza na abertura do app (D275)', () => {
  const seed = async (arm: ArmazenamentoDaFila) =>
    gravar(
      arm,
      registro(Q1, 'A'), // válido, da conta
      registro(Q2, 'B', { validaAte: AGORA - 1 }), // vencido
      registro(Q1, 'C', { contaId: OUTRA_CONTA }), // válido, de outra conta
    );

  it('deve, COM sessão, apagar o vencido e o de conta diferente, uma vez por carga de página', async () => {
    mocksDaSessao();
    criarServidor();
    const { armazenamento, chamadas, base } = espiao(BANCO);
    const aba = await abaLogada({ armazenamentoDaFila: armazenamento });
    await seed(base);

    const tela = renderizar(aba, { caminho: '/' });
    await tela.na.findByRole('button', { name: textos.painel.sair });
    await waitFor(async () => expect(await base.contarPendentesDaConta(OUTRA_CONTA)).toBe(0));

    expect(await base.contarPendentesDaConta(CONTA)).toBe(1); // só o válido da conta ficou
    tela.unmount();
    renderizar(aba, { caminho: '/' });
    await esperar(80);
    expect(chamadas.filter((c) => c === 'limparNaAbertura')).toHaveLength(1);
  });

  it('deve, SEM sessão (login), apagar só o vencido', async () => {
    mocksDaSessao();
    criarServidor();
    const { armazenamento, base } = espiao(BANCO);
    const aba = criarAba({ banco: BANCO, armazenamentoDaFila: armazenamento }); // sem sessão gravada
    await seed(base);

    const tela = renderizar(aba, { caminho: '/' });
    await tela.na.findByRole('heading', { level: 1, name: textos.entrar.titulo });
    await esperar(100);

    expect(await base.contarPendentesDaConta(CONTA)).toBe(1); // o vencido saiu
    expect(await base.contarPendentesDaConta(OUTRA_CONTA)).toBe(1); // a de outra conta NÃO sai sem sessão
  });
});

describe('o que a 5b decidiu e a 5c aplica', () => {
  it('deve a segunda aba ter o título "Prova aberta em outra aba"', async () => {
    mocksDaSessao();
    criarServidor();
    const locks = criarLocksFalsos();
    const primeira = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await primeira.na.findByRole('heading', tituloDaQuestao(1));

    const segunda = renderizar(await abaLogada({ gerenciadorDeProva: locks }));

    expect(
      await segunda.na.findByRole('heading', { level: 1, name: 'Prova aberta em outra aba' }),
    ).toBeVisible();
    expect(
      segunda.na.queryByRole('heading', { level: 1, name: textos.tentativa.titulo }),
    ).toBeNull();
  });

  it('deve ao assumir ter o foco no h1 ENQUANTO carrega e, depois, UMA vez no título da questão', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const locks = criarLocksFalsos();
    const primeira = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await primeira.na.findByRole('heading', tituloDaQuestao(1));
    const segunda = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await segunda.na.findByText(textos.tentativa.outraAba.aviso);
    s.atrasoDoGet = 400; // a prova da aba que assume demora a carregar

    primeira.unmount();

    // (consulta de novo a cada tentativa: o h1 de "carregando" é trocado quando a tela passa do disco para o GET)
    await waitFor(() =>
      expect(
        segunda.na.getByRole('heading', { level: 1, name: textos.tentativa.titulo }),
      ).toHaveFocus(),
    ); // enquanto carrega
    await waitFor(() => expect(segunda.na.getByRole('heading', tituloDaQuestao(1))).toHaveFocus()); // depois de carregar, UMA vez
    const titulo = segunda.na.getByRole('heading', tituloDaQuestao(1));
    segunda.na.getByRole<HTMLInputElement>('radio', { name: /^B\) / }).focus(); // o aluno vai para uma alternativa
    await esperar(80);
    expect(titulo).not.toHaveFocus(); // o foco NÃO volta sozinho ao título
  });

  it('deve SUPRIMIR o aviso "Esta aba assumiu a prova" quando a tentativa já terminou', async () => {
    mocksDaSessao();
    const s = criarServidor();
    const locks = criarLocksFalsos();
    const primeira = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await primeira.na.findByRole('heading', tituloDaQuestao(1));
    const segunda = renderizar(await abaLogada({ gerenciadorDeProva: locks }));
    await segunda.na.findByText(textos.tentativa.outraAba.aviso);
    s.status = 'FINALIZADA';

    primeira.unmount();

    expect(await segunda.na.findByText(textos.tentativa.encerrada)).toBeInTheDocument();
    expect(segunda.na.queryByText(textos.tentativa.outraAba.assumiu)).toBeNull();
  });
});

describe('eventos de rede e de visibilidade na tela (D272)', () => {
  /** Escolhe A na questão 1 com o primeiro PUT falhando; a rodada por evento reenvia SEM esperar o recuo de 1 s. */
  async function comUmPutQueFalhou() {
    mocksDaSessao();
    const s = criarServidor();
    s.aoPut = (n) =>
      n === 1
        ? HttpResponse.error()
        : HttpResponse.json({ questaoId: Q1, alternativa: 'A', tempoGastoMs: null });
    const tela = renderizar(await abaLogada());
    await tela.na.findByRole('heading', tituloDaQuestao(1));
    fireEvent.click(tela.na.getByRole('radio', { name: /^A\) / }));
    await waitFor(() => expect(s.puts).toHaveLength(1));
    await waitFor(() =>
      expect(tela.na.getByText(textos.tentativa.estado.reenviando(1))).toBeInTheDocument(),
    );
    return { s, tela };
  }

  it('deve o `online` disparar UMA rodada e uma rajada de `online` não virar laço', async () => {
    const { s } = await comUmPutQueFalhou();

    await act(async () => {
      for (let n = 0; n < 4; n++) window.dispatchEvent(new Event('online'));
      await new Promise((resolver) => setTimeout(resolver, 80));
    });

    expect(s.puts).toHaveLength(2); // UM reenvio, na hora (o recuo era de 1 s)
  });

  it('deve o `visibilitychange` visível disparar a rodada (e o oculto não)', async () => {
    const { s } = await comUmPutQueFalhou();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((resolver) => setTimeout(resolver, 40));
    });
    expect(s.puts).toHaveLength(1); // oculto: só grava o lote, não manda

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((resolver) => setTimeout(resolver, 80));
    });

    expect(s.puts).toHaveLength(2);
  });

  it('deve o `offline` só adiantar o aviso "Sem conexão" (sem parar nada) e o `online` tirá-lo', async () => {
    mocksDaSessao();
    const s = criarServidor();
    s.aoPut = () => new Promise<Response>(() => undefined); // o PUT fica em voo: sem falha, sem aviso por conta própria
    const tela = renderizar(await abaLogada());
    await tela.na.findByRole('heading', tituloDaQuestao(1));
    fireEvent.click(tela.na.getByRole('radio', { name: /^A\) / }));
    await waitFor(() => expect(s.puts).toHaveLength(1));
    expect(tela.na.queryByText(textos.tentativa.semConexao(1))).toBeNull();

    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(await tela.na.findByText(textos.tentativa.semConexao(1))).toBeInTheDocument();
    expect(s.puts).toHaveLength(1); // o `offline` não parou nem mandou nada

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(tela.na.queryByText(textos.tentativa.semConexao(1))).toBeNull());
  });

  it('NÃO deve haver rodada com a tentativa encerrada (a tela mostra "já terminou")', async () => {
    mocksDaSessao();
    const s = criarServidor();
    s.status = 'FINALIZADA';
    const tela = renderizar(await abaLogada());
    await tela.na.findByText(textos.tentativa.encerrada);

    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await new Promise((resolver) => setTimeout(resolver, 60));
    });

    expect(s.puts).toEqual([]);
  });
});
