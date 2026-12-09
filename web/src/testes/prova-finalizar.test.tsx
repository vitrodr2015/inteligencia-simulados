import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { chaveDoHistorico } from '../historico/api';
import { TEMPO_DA_CONFERENCIA_MS } from '../tentativa/ConfirmarFinalizacao';
import { criarRelogioDoServidor } from '../relogio/relogioDoServidor';
import { textos } from '../textos';
import { criarAba, parDeTokens, TOKEN_DE_REFRESH, url, USUARIO_FICTICIO } from './ajudas';
import { servidor } from './servidor';

// O contador e o 0:00 na tela inteira (fatia 4c). Relógio FALSO: o relógio local do app é injetado e controlado pelo teste, e os
// temporizadores (tique do contador, 2 s do GET, 3 s dos envios, recuos) são os do vitest. Conteúdo FICTÍCIO.
//
// Com `setTimeout` falso o `findBy`/`waitFor` do testing-library trava (ele usa o `setTimeout` global); por isso as esperas por
// rede usam `esperar`, que gira o `setImmediate` REAL (não falsificado) até a condição valer, sem mover o relógio falso.

const REFRESH = url('/api/v1/auth/refresh');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const RESPOSTA = url('/api/v1/tentativas/:id/respostas/:questaoId');
const FINALIZAR = url('/api/v1/tentativas/:id/finalizar');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const PARADA = 1_900_000_000_000; // o "agora" verdadeiro do servidor no início (segundo exato)

function questao(n: number) {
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

/** O mundo do teste: o relógio VERDADEIRO do servidor e o relógio LOCAL do aparelho, que o teste move separadamente. */
function criarMundo(duracaoMs = 600_000) {
  const verdade = { agora: PARADA };
  const local = { mono: 5000, parede: PARADA + 3_000_000 }; // o relógio de parede do aparelho está adiantado em ~50 min
  const relogio = criarRelogioDoServidor({
    relogio: { mono: () => local.mono, parede: () => local.parede },
  });
  return {
    verdade,
    local,
    relogio,
    prazoMs: PARADA + duracaoMs,
    /** Passa o tempo; `extraNoCliente` é o quanto o relógio do aparelho anda A MAIS que o do servidor (relógio errado). */
    avancar(ms: number, extraNoCliente = 0) {
      verdade.agora += ms;
      local.mono += ms + extraNoCliente;
      local.parede += ms + extraNoCliente;
    },
    /** O cabeçalho Date que o servidor manda: o instante verdadeiro, truncado em segundos. */
    cabecalhos: () => ({ Date: new Date(Math.floor(verdade.agora / 1000) * 1000).toUTCString() }),
  };
}

type Mundo = ReturnType<typeof criarMundo>;
type Resposta = Promise<Response> | Response;

/** O corpo do GET /tentativas/{id}; `respostas` são as que o servidor tem. */
function tentativaDoServidor(
  mundo: Mundo,
  respostas: { questaoId: string; alternativa: string | null; tempoGastoMs: null }[],
) {
  return {
    id: ID,
    provaId: uuid(1),
    status: 'EM_ANDAMENTO',
    iniciadaEm: '2026-12-08T12:00:00.000Z',
    prazoEm: new Date(mundo.prazoMs).toISOString(),
    finalizadaEm: null,
    nota: null,
    tempoRestanteSegundos: null,
    questoes: [questao(1), questao(2)],
    respostas,
  };
}

function criarServidor(mundo: Mundo) {
  const estado = {
    gets: 0,
    status: 'EM_ANDAMENTO',
    ordem: [] as string[],
    corposDosPut: [] as string[],
    puts: 0,
    finalizacoes: 0,
    corposDoFinalizar: [] as string[],
    aoGet: null as (() => Resposta) | null,
    aoPut: null as ((n: number) => Resposta) | null,
    aoFinalizar: null as ((n: number) => Resposta) | null,
  };
  const comData = (corpo: unknown, status = 200) =>
    HttpResponse.json(corpo as never, { status, headers: mundo.cabecalhos() });
  servidor.use(
    http.get(TENTATIVA, () => {
      estado.gets++;
      estado.ordem.push('GET');
      if (estado.aoGet) return estado.aoGet();
      return comData(tentativaDoServidor(mundo, []));
    }),
    http.put(RESPOSTA, async ({ request, params }) => {
      estado.corposDosPut.push(await request.text());
      estado.puts++;
      estado.ordem.push('PUT');
      if (estado.aoPut) return estado.aoPut(estado.puts);
      return comData({ questaoId: params.questaoId, alternativa: 'A', tempoGastoMs: null });
    }),
    http.post(FINALIZAR, async ({ request }) => {
      estado.finalizacoes++;
      estado.corposDoFinalizar.push(await request.text());
      estado.ordem.push('FINALIZAR');
      if (estado.aoFinalizar) return estado.aoFinalizar(estado.finalizacoes);
      // O padrão aqui é um corpo SEM a contagem: estes testes são da SEQUÊNCIA do 0:00 e a prova segue à mostra com o aviso. A tela
      // final (com a lista branca) é coberta em prova-finalizar.test.tsx.
      return comData({
        id: ID,
        status: 'FINALIZADA',
        finalizadaEm: '2026-12-08T12:10:00.000Z',
        nota: 3,
        total: 5,
        acertos: 3,
        erros: 1,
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
  return { estado, comData };
}

async function abaLogada(mundo: Mundo, canal?: string) {
  const aba = criarAba({ relogio: mundo.relogio, ...(canal ? { canal } : {}) });
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  let renovacoes = 0;
  servidor.use(
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
    http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
  );
  return aba;
}

function renderizar(
  aba: ReturnType<typeof criarAba>,
  consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[`/tentativas/${ID}`]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Gira o `setImmediate` real (rede do msw, microtarefas, renderização) até a condição valer. NÃO move o relógio falso. */
async function esperar(condicao: () => boolean, rodadas = 600) {
  for (let n = 0; n < rodadas; n++) {
    if (condicao()) return;
    await act(async () => {
      await new Promise<void>((resolver) => setImmediate(resolver));
    });
  }
  throw new Error('a condição esperada não chegou');
}

const temTexto = (texto: string) => screen.queryByText(texto, { exact: false }) !== null;
const temTitulo = (n: number) =>
  screen.queryByRole('heading', { level: 2, name: textos.tentativa.tituloDaQuestao(n, 2) }) !==
  null;
const radio = (letra: string) => screen.getByRole('radio', { name: new RegExp(`^${letra}\\) `) });
const radios = () => screen.getAllByRole('radio') as HTMLInputElement[];
/** Move os temporizadores do vitest (o tique do contador, o limite de 2 s do GET, os 3 s dos envios e os recuos). */
const passar = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const contador = () => screen.getByRole('timer');

/** Abre a prova, espera o primeiro GET (a primeira amostra do relógio) e deixa o tique do contador rodar. */
async function abrir(
  mundo: Mundo,
  configurar?: (s: ReturnType<typeof criarServidor>) => void,
  consultas?: QueryClient,
) {
  const s = criarServidor(mundo);
  configurar?.(s);
  const aba = await abaLogada(mundo);
  const tela = renderizar(aba, consultas);
  await esperar(() => temTitulo(1) && mundo.relogio.amostras().length > 0);
  await passar(250);
  return { s, aba, tela };
}

/** Leva o contador LOCAL até sobrar `restanteLocalMs`; o relógio do aparelho anda `extraNoCliente` a mais que o do servidor. */
async function chegarAoZero(mundo: Mundo, extraNoCliente = 0, restanteLocalMs = 500) {
  const restante = mundo.relogio.restanteMinimoMs(mundo.prazoMs) ?? 0;
  const total = restante - restanteLocalMs; // quanto o relógio LOCAL precisa andar
  mundo.avancar(total - extraNoCliente, extraNoCliente);
  await passar(250);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  // O TanStack Query entrega as notificações com `setTimeout(0)`, que aqui é falso: com o `setImmediate` real elas chegam.
  notifyManager.setScheduler((tarefa) => setImmediate(tarefa));
});
afterEach(() => {
  vi.useRealTimers();
  notifyManager.setScheduler((tarefa) => setTimeout(tarefa, 0));
});

// ---------------------------------------------------------------------------------------------------------------------
// Fatia 4d: o botão "Finalizar prova", a confirmação em linha, a conferência com o servidor e a tela final.
// ---------------------------------------------------------------------------------------------------------------------

const botoesDeFinalizar = () =>
  screen.getAllByRole('button', { name: textos.tentativa.finalizar.botao });
const noRodape = () =>
  within(screen.getByRole('group', { name: textos.tentativa.navegacao })).queryAllByRole('button', {
    name: textos.tentativa.finalizar.botao,
  });
const confirmacao = () => screen.queryByRole('region', { name: textos.tentativa.finalizar.titulo });
const botao = (nome: string) => screen.getByRole('button', { name: nome });
const irParaAUltima = () => fireEvent.click(botao(textos.tentativa.proxima));
const tituloFinal = (nome: string) => screen.queryByRole('heading', { level: 1, name: nome });
/** O DOM inteiro (texto e atributos), para provar o que NUNCA aparece. */
const domInteiro = () =>
  [
    document.body.textContent ?? '',
    ...[...document.body.querySelectorAll('*')].flatMap((e) =>
      [...e.attributes].map((a) => a.value),
    ),
  ].join('\n');

const QUESTAO_1 = uuid(101);
const QUESTAO_2 = uuid(102);

/** Abre a confirmação pelo botão do rodapé da última questão e espera a conferência com o servidor terminar. */
async function abrirConfirmacao(s: ReturnType<typeof criarServidor>, esperarConferencia = true) {
  irParaAUltima();
  await esperar(() => temTitulo(2));
  fireEvent.click(noRodape()[0] as HTMLElement);
  await esperar(() => confirmacao() !== null);
  if (esperarConferencia) {
    await esperar(() => !temTexto(textos.tentativa.finalizar.conferindo));
  }
  return s;
}

describe('o botão Finalizar prova e a confirmação em linha (D264)', () => {
  it('deve aparecer no painel do mapa SEMPRE e no rodapé SÓ na última questão (no lugar de "Próxima")', async () => {
    const mundo = criarMundo();
    await abrir(mundo);

    expect(botoesDeFinalizar()).toHaveLength(1); // só o do mapa
    expect(noRodape()).toHaveLength(1); // o do mapa está dentro do grupo de navegação
    expect(botao(textos.tentativa.proxima)).toBeEnabled();

    irParaAUltima();
    await esperar(() => temTitulo(2));

    expect(botoesDeFinalizar()).toHaveLength(2); // o do mapa e o do rodapé
    expect(screen.queryByRole('button', { name: textos.tentativa.proxima })).toBeNull();
  });

  it('deve abrir a MESMA confirmação pelos dois botões, com o foco no título', async () => {
    const mundo = criarMundo();
    await abrir(mundo);

    fireEvent.click(botoesDeFinalizar()[0] as HTMLElement); // o do mapa, na primeira questão
    await esperar(() => confirmacao() !== null);
    const titulo = screen.getByRole('heading', {
      level: 2,
      name: textos.tentativa.finalizar.titulo,
    });
    expect(titulo).toHaveFocus();
    expect(confirmacao()).toHaveAttribute('aria-labelledby', titulo.id);
    expect(screen.getAllByRole('region', { name: textos.tentativa.finalizar.titulo })).toHaveLength(
      1,
    );

    fireEvent.click(botao(textos.tentativa.finalizar.voltarAProva));
    await esperar(() => confirmacao() === null);
    irParaAUltima();
    await esperar(() => temTitulo(2));
    fireEvent.click(noRodape().at(-1) as HTMLElement); // o do rodapé
    await esperar(() => confirmacao() !== null);

    expect(screen.getAllByRole('region', { name: textos.tentativa.finalizar.titulo })).toHaveLength(
      1,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: textos.tentativa.finalizar.titulo }),
    ).toHaveFocus();
  });

  it('deve "Voltar à prova" fechar e DEVOLVER o foco ao botão que abriu', async () => {
    const mundo = criarMundo();
    await abrir(mundo);
    irParaAUltima();
    await esperar(() => temTitulo(2));
    const doRodape = noRodape().at(-1) as HTMLElement;
    fireEvent.click(doRodape);
    await esperar(() => confirmacao() !== null);

    fireEvent.click(botao(textos.tentativa.finalizar.voltarAProva));
    await esperar(() => confirmacao() === null);

    expect(doRodape).toHaveFocus();
  });

  it('deve contar em branco e marcadas com singular e plural, e NÃO pausar o cronômetro', async () => {
    const mundo = criarMundo();
    const s = await abrir(mundo).then((r) => r.s);
    await abrirConfirmacao(s);

    expect(screen.getByText(textos.tentativa.finalizar.emBranco(2))).toBeInTheDocument();
    expect(screen.getByText(textos.tentativa.finalizar.marcadas(0))).toBeInTheDocument();
    expect(textos.tentativa.finalizar.emBranco(1)).toBe('1 questão em branco.');
    expect(textos.tentativa.finalizar.emBranco(2)).toBe('2 questões em branco.');
    expect(textos.tentativa.finalizar.marcadas(1)).toBe('1 questão marcada para revisar.');
    expect(textos.tentativa.finalizar.marcadas(3)).toBe('3 questões marcadas para revisar.');

    const antes = contador().textContent;
    mundo.avancar(5000);
    await passar(250);
    expect(contador().textContent).not.toBe(antes); // o tempo segue correndo com a confirmação aberta
  });

  it('deve mostrar a contagem de em branco e marcadas da tela (resposta escolhida sai das em branco)', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    fireEvent.click(radio('A'));
    await esperar(() => s.estado.puts === 1);
    fireEvent.click(botao(textos.tentativa.marcarRevisar));

    await abrirConfirmacao(s);

    expect(screen.getByText(textos.tentativa.finalizar.emBranco(1))).toBeInTheDocument();
    expect(screen.getByText(textos.tentativa.finalizar.marcadas(1))).toBeInTheDocument();
  });

  it('deve avisar das respostas AINDA NÃO confirmadas e dizer que as que não chegarem podem não ser contadas', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = () => new Promise(() => undefined); // o servidor nunca confirma
    });
    fireEvent.click(radio('A'));
    await esperar(() => s.estado.puts === 1);

    await abrirConfirmacao(s);

    expect(screen.getByText(textos.tentativa.finalizar.naoConfirmadas(1))).toBeInTheDocument();
    expect(textos.tentativa.finalizar.naoConfirmadas(1)).toMatch(/podem não ser contadas/);
    expect(textos.tentativa.finalizar.naoConfirmadas(2)).toMatch(/2 respostas ainda não foram/);
  });

  it('deve abrir SEM travar nada: só o GET de conferência sai e a prova segue editável', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    const antes = s.estado.ordem.length;

    await abrirConfirmacao(s);

    expect(s.estado.ordem.slice(antes)).toEqual(['GET']); // um GET, nenhum PUT nem FINALIZAR
    expect(s.estado.finalizacoes).toBe(0);
    for (const r of radios()) expect(r).toBeEnabled(); // nada travado
  });
});

describe('a conferência com o servidor ao abrir a confirmação (D265)', () => {
  const doServidor = (...respostas: [string, string | null][]) =>
    respostas.map(([questaoId, alternativa]) => ({ questaoId, alternativa, tempoGastoMs: null }));

  function comRespostasNoServidor(
    s: ReturnType<typeof criarServidor>,
    mundo: Mundo,
    respostas: ReturnType<typeof doServidor>,
  ) {
    // O primeiro GET (o do mount) vem vazio; o da conferência traz estas respostas.
    s.estado.aoGet = () =>
      s.estado.gets === 1
        ? s.comData(tentativaDoServidor(mundo, []))
        : s.comData(tentativaDoServidor(mundo, respostas));
  }

  it('deve NÃO avisar quando a tela e o servidor concordam', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    fireEvent.click(radio('A'));
    await esperar(() => s.estado.puts === 1);
    comRespostasNoServidor(s, mundo, doServidor([QUESTAO_1, 'A']));

    await abrirConfirmacao(s);

    expect(temTexto('O servidor tem')).toBe(false);
    expect(screen.queryByText(textos.tentativa.finalizar.naoConferiu)).toBeNull();
    expect(screen.queryByRole('button', { name: textos.tentativa.finalizar.verSalvo })).toBeNull();
    expect(
      screen.getByRole('button', { name: textos.tentativa.finalizar.confirmar }),
    ).toBeEnabled();
  });

  it('deve avisar, NOMEANDO as questões, e oferecer os dois botões quando o servidor tem outra coisa', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    comRespostasNoServidor(s, mundo, doServidor([QUESTAO_1, 'C'], [QUESTAO_2, 'D']));

    await abrirConfirmacao(s);

    expect(
      screen.getByText(textos.tentativa.finalizar.diferenca('1 e 2', 2), { exact: false }),
    ).toBeInTheDocument();
    expect(temTexto('outra aba ou em outro aparelho')).toBe(true);
    expect(screen.getByRole('button', { name: textos.tentativa.finalizar.verSalvo })).toBeEnabled();
    expect(
      screen.getByRole('button', { name: textos.tentativa.finalizar.finalizarMesmoAssim }),
    ).toBeEnabled();
    expect(s.estado.finalizacoes).toBe(0); // a tela NÃO decide pelo aluno
  });

  it('deve "Ver o que está salvo" adotar o servidor, fechar a confirmação e NÃO finalizar', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    comRespostasNoServidor(s, mundo, doServidor([QUESTAO_1, 'C']));
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.verSalvo));
    await esperar(() => confirmacao() === null);

    expect(s.estado.finalizacoes).toBe(0);
    expect(s.estado.puts).toBe(0); // adotar o que o servidor tem não reenvia nada
    expect(screen.getByRole('button', { name: 'Questão 1, respondida' })).toBeInTheDocument();
    expect(contador()).toBeInTheDocument(); // a prova segue à mostra
  });

  it('NÃO deve sobrescrever escolha pendente ao adotar, e a pendente nunca conta como diferença', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = () => new Promise(() => undefined); // a escolha da questão 1 fica pendente
    });
    fireEvent.click(radio('A')); // questão 1: pendente (o servidor tem 'C' lá)
    await esperar(() => s.estado.puts === 1);
    comRespostasNoServidor(s, mundo, doServidor([QUESTAO_1, 'C'], [QUESTAO_2, 'D']));

    await abrirConfirmacao(s);

    // só a questão 2 é diferença: a 1 tem resposta pendente e nunca conta
    expect(temTexto(textos.tentativa.finalizar.diferenca('2', 1))).toBe(true);
    fireEvent.click(botao(textos.tentativa.finalizar.verSalvo));
    await esperar(() => confirmacao() === null);

    expect(screen.getByRole('button', { name: 'Questão 2, respondida' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Questão 1, enviando' })).toBeInTheDocument(); // a escolha local pendente ficou como estava
  });

  it('deve "Finalizar mesmo assim" finalizar UMA vez com o que o servidor tem', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    comRespostasNoServidor(s, mundo, doServidor([QUESTAO_1, 'C']));
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.finalizarMesmoAssim));
    await esperar(() => s.estado.finalizacoes === 1);

    expect(s.estado.finalizacoes).toBe(1);
  });

  it('deve avisar que não foi possível conferir quando o GET falha e DEIXAR finalizar', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    s.estado.aoGet = () => HttpResponse.error();

    await abrirConfirmacao(s);

    expect(screen.getByText(textos.tentativa.finalizar.naoConferiu)).toBeInTheDocument();
    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => s.estado.finalizacoes === 1);
  });

  it('deve desistir da conferência aos 2 s (GET que não responde) e deixar finalizar', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    s.estado.aoGet = () => new Promise(() => undefined);
    irParaAUltima();
    await esperar(() => temTitulo(2));
    fireEvent.click(noRodape().at(-1) as HTMLElement);
    await esperar(() => temTexto(textos.tentativa.finalizar.conferindo));
    expect(
      screen.getByRole('button', { name: textos.tentativa.finalizar.confirmar }),
    ).toBeDisabled();

    await passar(TEMPO_DA_CONFERENCIA_MS);
    await esperar(() => temTexto(textos.tentativa.finalizar.naoConferiu));

    expect(
      screen.getByRole('button', { name: textos.tentativa.finalizar.confirmar }),
    ).toBeEnabled();
  });
});

describe('confirmar e a tela final (D263, D264)', () => {
  const corpoCompleto = (status: 'FINALIZADA' | 'EXPIRADA', extra: object = {}) => ({
    id: ID,
    status,
    finalizadaEm: '2026-12-08T12:10:00.000Z',
    nota: 3,
    total: 5,
    acertos: 3,
    erros: 1,
    emBranco: 1,
    ...extra,
  });

  it('deve travar, esperar os envios e finalizar UMA vez, e reenviar o que não foi confirmado', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = (n) =>
        n === 1
          ? HttpResponse.error()
          : srv.comData({ questaoId: QUESTAO_1, alternativa: 'A', tempoGastoMs: null });
    });
    fireEvent.click(radio('A')); // o 1º PUT falha: fica com erro, aguardando reenvio
    await esperar(() => s.estado.puts === 1);
    await esperar(() => temTexto(textos.tentativa.estado.reenviando(1)));
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => s.estado.finalizacoes === 1);

    expect(s.estado.puts).toBe(2); // o não confirmado foi reenviado ao finalizar
    expect(s.estado.ordem.filter((o) => o !== 'GET').slice(-2)).toEqual(['PUT', 'FINALIZAR']); // enviar e SÓ DEPOIS finalizar
    expect(s.estado.finalizacoes).toBe(1);
  });

  it('deve invalidar o historico (sem busca-lo) quando o finalizar da certo, e nao antes', async () => {
    const mundo = criarMundo();
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const chave = chaveDoHistorico(USUARIO_FICTICIO.id);
    consultas.setQueryData(chave, { pages: [], pageParams: [] }); // o histórico já esteve aberto: está no cache
    const { s } = await abrir(
      mundo,
      (srv) => {
        srv.estado.aoFinalizar = () => srv.comData(corpoCompleto('FINALIZADA'));
      },
      consultas,
    );
    await abrirConfirmacao(s);
    expect(consultas.getQueryState(chave)?.isInvalidated).toBe(false);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => tituloFinal(textos.tentativa.final.tituloFinalizada) !== null);

    expect(consultas.getQueryState(chave)?.isInvalidated).toBe(true);
  });

  it('deve mostrar "Prova enviada" com a nota, o total e a contagem, e nada mais, no 200 FINALIZADA', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoFinalizar = () =>
        srv.comData(
          corpoCompleto('FINALIZADA', {
            nota: 4, // a nota é a que a API entrega (aqui diferente dos acertos de propósito): a tela nunca calcula
            gabarito: 'B',
            explicacao: 'EXPLICACAO-HOSTIL',
            correta: true,
            itens: [{ numero: 1, gabarito: 'A', correta: false }],
          }),
        );
    });
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => tituloFinal(textos.tentativa.final.tituloFinalizada) !== null);

    expect(tituloFinal(textos.tentativa.final.tituloFinalizada)).toHaveFocus();
    expect(screen.getByText('Nota: 4')).toBeInTheDocument();
    expect(screen.getByText('Total de questões: 5')).toBeInTheDocument();
    expect(screen.getByText('Acertos: 3 · Erros: 1 · Em branco: 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
      'href',
      '/',
    );
    // D280: o link para a revisão, na rota própria (a tela final continua sem gabarito)
    expect(screen.getByRole('link', { name: textos.resultado.verResultado })).toHaveAttribute(
      'href',
      `/tentativas/${ID}/resultado`,
    );
    // a tela final SUBSTITUI a prova: nem questão, nem alternativa, nem contador
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('timer')).toBeNull();
    // o servidor hostil não vaza nada além da lista branca
    expect(domInteiro()).not.toMatch(/gabarito|EXPLICACAO-HOSTIL|correta|certa|errada/i);
    expect(screen.queryByRole('button', { name: /resultado/i })).toBeNull();
  });

  it('deve mostrar "O tempo acabou" e a frase de EXPIRADA, e listar as respostas "não contadas"', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = () => HttpResponse.error(); // nunca confirma (e o reenvio também falha)
      srv.estado.aoFinalizar = () =>
        srv.comData(corpoCompleto('EXPIRADA', { nota: 0, acertos: 0, erros: 0, emBranco: 5 }));
    });
    fireEvent.click(radio('A'));
    await esperar(() => s.estado.puts === 1);
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await passar(3000); // os envios esperam no máximo 3 s
    await esperar(() => tituloFinal(textos.tentativa.final.tituloExpirada) !== null);

    expect(screen.getByText(textos.tentativa.final.fraseExpirada)).toBeInTheDocument();
    expect(screen.getByText(textos.tentativa.final.naoContadas(1, '1'))).toBeInTheDocument();
    expect(tituloFinal(textos.tentativa.final.tituloFinalizada)).toBeNull();
  });

  it('NUNCA deve presumir FINALIZADA só porque veio 200: o título segue o status do corpo', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoFinalizar = () => srv.comData(corpoCompleto('EXPIRADA'));
    });
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => tituloFinal(textos.tentativa.final.tituloExpirada) !== null);

    expect(tituloFinal(textos.tentativa.final.tituloFinalizada)).toBeNull();
  });

  it('deve manter a prova à mostra, com o aviso e "Tentar de novo", e NÃO a tela final, quando o finalizar falha', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoFinalizar = () => srv.comData({ codigo: 'ERRO_INTERNO' }, 500);
    });
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    for (const espera of [0, 1000, 2000, 4000, 8000, 15_000]) await passar(espera);
    await esperar(() => temTexto(textos.tentativa.fim.falhou));

    expect(
      screen.getByRole('button', { name: textos.tentativa.fim.tentarDeNovo }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toBeInTheDocument();
    expect(tituloFinal(textos.tentativa.final.tituloFinalizada)).toBeNull();
    expect(screen.getByRole('timer')).toBeInTheDocument(); // a prova segue à mostra
  });

  it('deve invalidar o cache da tentativa ao terminar (voltar à rota mostra o estado encerrado)', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    await abrirConfirmacao(s);
    const antes = s.estado.gets;

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => tituloFinal(textos.tentativa.final.tituloFinalizada) !== null);
    await esperar(() => s.estado.gets > antes);

    expect(s.estado.gets).toBe(antes + 1); // UMA releitura, da invalidação
  });

  it('deve nunca chamar /resultado, não mandar tempoGastoMs e finalizar sem corpo', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    const visitadas: string[] = [];
    servidor.events.on('request:start', ({ request }) =>
      visitadas.push(new URL(request.url).pathname),
    );
    fireEvent.click(radio('A'));
    await esperar(() => s.estado.puts === 1);
    s.estado.aoGet = () =>
      s.comData(
        tentativaDoServidor(
          mundo,
          s.estado.gets === 1
            ? []
            : [{ questaoId: QUESTAO_1, alternativa: 'A', tempoGastoMs: null }],
        ),
      );
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => tituloFinal(textos.tentativa.final.tituloFinalizada) !== null);
    servidor.events.removeAllListeners();

    expect(visitadas.some((caminho) => /\/resultado$/.test(caminho))).toBe(false);
    expect(JSON.stringify(s.estado.corposDosPut)).not.toMatch(/tempoGastoMs/i);
    expect(s.estado.corposDoFinalizar).toEqual(['']);
  });
});

describe('a tela final NEUTRA e o 200 que não encerra (D267)', () => {
  const corpo = (status: string | null | undefined, extra: object = {}) => ({
    id: ID,
    status,
    finalizadaEm: '2026-12-08T12:10:00.000Z',
    nota: 3,
    total: 5,
    acertos: 3,
    erros: 1,
    emBranco: 1,
    ...extra,
  });
  const NUMEROS = /Nota:|Total de questões|Acertos|Erros|Em branco/;

  async function confirmarComCorpo(corpoDoFinalizar: object) {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoFinalizar = () => srv.comData(corpoDoFinalizar);
    });
    await abrirConfirmacao(s);
    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => s.estado.finalizacoes === 1);
    return s;
  }

  it.each([
    ['FINALIZADA', textos.tentativa.final.tituloFinalizada],
    ['EXPIRADA', textos.tentativa.final.tituloExpirada],
  ] as const)(
    'deve mostrar a tela final NEUTRA (%s): título, "Não conseguimos mostrar a nota agora.", link e NENHUM número',
    async (status, titulo) => {
      await confirmarComCorpo(corpo(status, { nota: undefined, total: undefined }));
      await esperar(() => tituloFinal(titulo) !== null);

      expect(tituloFinal(titulo)).toHaveFocus();
      expect(screen.getByText(textos.tentativa.final.semNota)).toBeInTheDocument();
      expect(textos.tentativa.final.semNota).toBe('Não conseguimos mostrar a nota agora.');
      expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
        'href',
        '/',
      );
      expect(document.body.textContent).not.toMatch(NUMEROS);
      expect(screen.queryAllByRole('radio')).toHaveLength(0); // a prova saiu de cena
      expect(screen.queryByRole('button', { name: textos.tentativa.fim.tentarDeNovo })).toBeNull();
      expect(screen.queryByText(textos.tentativa.final.fraseExpirada) !== null).toBe(
        status === 'EXPIRADA',
      );
    },
  );

  it.each([
    ['nota ausente', { nota: undefined }],
    ['total como texto', { total: '5' }],
    ['acertos negativos', { acertos: -1 }],
    ['erros fracionários', { erros: 1.5 }],
    ['emBranco NaN', { emBranco: null }],
    ['nota infinita', { nota: 1e400 }],
  ])('deve ir à tela final NEUTRA (e não ao aviso) quando o 200 traz %s', async (_nome, troca) => {
    await confirmarComCorpo(corpo('FINALIZADA', troca));
    await esperar(() => tituloFinal(textos.tentativa.final.tituloFinalizada) !== null);

    expect(screen.getByText(textos.tentativa.final.semNota)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(NUMEROS);
    expect(screen.queryByText(textos.tentativa.fim.falhou)).toBeNull();
  });

  it('deve a tela neutra dizer quais respostas não foram contadas e nunca mostrar gabarito de servidor hostil', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = () => HttpResponse.error();
      srv.estado.aoFinalizar = () =>
        srv.comData(
          corpo('EXPIRADA', {
            nota: undefined,
            gabarito: 'B',
            explicacao: 'EXPLICACAO-HOSTIL',
            correta: true,
          }),
        );
    });
    fireEvent.click(radio('A'));
    await esperar(() => s.estado.puts === 1);
    await abrirConfirmacao(s);
    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await passar(3000);
    await esperar(() => tituloFinal(textos.tentativa.final.tituloExpirada) !== null);

    expect(screen.getByText(textos.tentativa.final.naoContadas(1, '1'))).toBeInTheDocument();
    expect(domInteiro()).not.toMatch(/gabarito|EXPLICACAO-HOSTIL|correta|certa|errada/i);
  });

  it.each([
    ['status EM_ANDAMENTO', 'EM_ANDAMENTO'],
    ['status desconhecido', 'OUTRO'],
    ['status nulo', null],
  ])(
    'deve manter a prova à mostra, com o aviso e "Tentar de novo", quando o 200 vem com %s (a tentativa não está encerrada)',
    async (_nome, status) => {
      await confirmarComCorpo(corpo(status));
      await esperar(() => temTexto(textos.tentativa.fim.falhou));

      expect(
        screen.getByRole('button', { name: textos.tentativa.fim.tentarDeNovo }),
      ).toBeInTheDocument();
      expect(screen.getByRole('timer')).toBeInTheDocument(); // a prova segue à mostra
      expect(tituloFinal(textos.tentativa.final.tituloFinalizada)).toBeNull();
      expect(tituloFinal(textos.tentativa.final.tituloExpirada)).toBeNull();
      expect(screen.queryByText(textos.tentativa.final.semNota)).toBeNull();
    },
  );

  it('deve não chamar /resultado nem mandar tempoGastoMs na tela neutra', async () => {
    const visitadas: string[] = [];
    servidor.events.on('request:start', ({ request }) =>
      visitadas.push(new URL(request.url).pathname),
    );
    const s = await confirmarComCorpo(corpo('FINALIZADA', { nota: undefined }));
    await esperar(() => tituloFinal(textos.tentativa.final.tituloFinalizada) !== null);
    servidor.events.removeAllListeners();

    expect(visitadas.some((caminho) => /\/resultado$/.test(caminho))).toBe(false);
    expect(JSON.stringify(s.estado.corposDosPut)).not.toMatch(/tempoGastoMs/i);
    expect(s.estado.corposDoFinalizar).toEqual(['']);
  });
});

describe('concorrência do encerramento (0:00 e botão: UMA máquina só)', () => {
  it('deve a confirmação aberta FECHAR quando o 0:00 chega, e o 0:00 seguir sozinho, uma execução só', async () => {
    const mundo = criarMundo();
    // O finalizar vem SEM a contagem: a tela final não aparece, então só o fechamento da confirmação pelo 0:00 a esconde.
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoFinalizar = () => srv.comData({ id: ID, status: 'FINALIZADA' });
    });
    await abrirConfirmacao(s);

    await chegarAoZero(mundo);
    await esperar(() => s.estado.finalizacoes === 1);
    await passar(5000);

    expect(confirmacao()).toBeNull();
    expect(s.estado.finalizacoes).toBe(1);
  });

  it('deve o duplo clique em "Confirmar e finalizar" chamar o finalizar UMA vez', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoFinalizar = () =>
        new Promise((resolver) =>
          setTimeout(() => resolver(srv.comData({ id: ID, status: 'FINALIZADA' })), 500),
        );
    });
    await abrirConfirmacao(s);
    const confirmar = botao(textos.tentativa.finalizar.confirmar);

    fireEvent.click(confirmar);
    fireEvent.click(confirmar);
    await passar(1000);
    await esperar(() => s.estado.finalizacoes >= 1);

    expect(s.estado.finalizacoes).toBe(1);
  });

  it('deve deixar "Finalizar prova" DESABILITADO fora da fase "contando" (enviando)', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoFinalizar = () => new Promise(() => undefined); // fica em "enviando"
    });
    await abrirConfirmacao(s);

    fireEvent.click(botao(textos.tentativa.finalizar.confirmar));
    await esperar(() => temTexto(textos.tentativa.fim.enviandoDoAluno));

    expect(confirmacao()).toBeNull(); // a confirmação fecha
    for (const b of botoesDeFinalizar()) expect(b).toBeDisabled();
    for (const r of radios()) expect(r).toBeDisabled(); // e a entrada está travada
    expect(temTexto(textos.tentativa.fim.enviando)).toBe(false); // não é o texto do "tempo acabou"
  });
});

describe('reabrir uma tentativa já encerrada (D266)', () => {
  it('deve manter o aviso "Esta tentativa já terminou" (o GET não traz total, acertos, erros nem em branco)', async () => {
    const mundo = criarMundo();
    const s = criarServidor(mundo);
    s.estado.aoGet = () =>
      s.comData({
        ...tentativaDoServidor(mundo, []),
        status: 'FINALIZADA',
        nota: 3,
        finalizadaEm: '2026-12-08T12:10:00.000Z',
        tempoRestanteSegundos: null,
        // o esquema do GET NÃO tem estes campos: um servidor que os mande por engano não muda a tela
        total: 5,
        acertos: 3,
        erros: 1,
        emBranco: 1,
      });
    const aba = await abaLogada(mundo);
    renderizar(aba);

    await esperar(() => temTexto(textos.tentativa.encerrada));

    expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: textos.resultado.verResultado })).toHaveAttribute(
      'href',
      `/tentativas/${ID}/resultado`,
    );
    expect(tituloFinal(textos.tentativa.final.tituloFinalizada)).toBeNull();
    expect(temTexto('Nota:')).toBe(false);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });
});
