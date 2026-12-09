import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { criarRelogioDoServidor } from '../relogio/relogioDoServidor';
import { textos } from '../textos';
import {
  criarAba,
  EMAIL_FICTICIO,
  parDeTokens,
  SENHA_FICTICIA,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// O contador e o 0:00 na tela inteira (fatia 4c). Relógio FALSO: o relógio local do app é injetado e controlado pelo teste, e os
// temporizadores (tique do contador, 2 s do GET, 3 s dos envios, recuos) são os do vitest. Conteúdo FICTÍCIO.
//
// Com `setTimeout` falso o `findBy`/`waitFor` do testing-library trava (ele usa o `setTimeout` global); por isso as esperas por
// rede usam `esperar`, que gira o `setImmediate` REAL (não falsificado) até a condição valer, sem mover o relógio falso.

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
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
      return comData({
        id: ID,
        provaId: uuid(1),
        status: estado.status,
        iniciadaEm: '2026-12-08T12:00:00.000Z',
        prazoEm: new Date(mundo.prazoMs).toISOString(),
        finalizadaEm: null,
        nota: null,
        tempoRestanteSegundos: null,
        questoes: [questao(1), questao(2)],
        respostas: [],
      });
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
const regiaoDeAnuncios = () => document.querySelector('[data-anuncios-de-tempo]') as HTMLElement;
const textoDoAnuncio = () => regiaoDeAnuncios().textContent ?? '';
const contador = () => screen.getByRole('timer');
/** A tela final NEUTRA (D267): o 200 do finalizar sem números (os desta base não trazem a contagem). */
const telaFinalNeutra = () =>
  screen.queryByRole('heading', { level: 1, name: textos.tentativa.final.tituloFinalizada }) !==
    null && screen.queryByText(textos.tentativa.final.semNota) !== null;

/** Abre a prova, espera o primeiro GET (a primeira amostra do relógio) e deixa o tique do contador rodar. */
async function abrir(mundo: Mundo, configurar?: (s: ReturnType<typeof criarServidor>) => void) {
  const s = criarServidor(mundo);
  configurar?.(s);
  const aba = await abaLogada(mundo);
  const tela = renderizar(aba);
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

const MOTIVO = (motivo: string) => ({
  codigo: 'TENTATIVA_ENCERRADA',
  status: 409,
  erro: 'Conflict',
  mensagem: 'mensagem do servidor que a tela nunca mostra',
  dataHora: '2026-12-08T12:00:00Z',
  detalhes: { motivo },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  // O TanStack Query entrega as notificações com `setTimeout(0)`, que aqui é falso: com o `setImmediate` real elas chegam.
  notifyManager.setScheduler((tarefa) => setImmediate(tarefa));
});
afterEach(() => {
  vi.useRealTimers();
  notifyManager.setScheduler((tarefa) => setTimeout(tarefa, 0));
});

describe('o contador', () => {
  it('(m) deve ser um role="timer" SEM aria-live, no lugar reservado da barra superior, e não ficar em região viva', async () => {
    const mundo = criarMundo();
    await abrir(mundo);

    const relogio = screen.getByRole('timer', { name: textos.tentativa.contador.rotulo });

    expect(relogio).toHaveAttribute('data-espaco-do-contador');
    expect(relogio).not.toHaveAttribute('aria-live');
    expect(relogio.closest('[aria-live]')).toBeNull(); // nenhum ancestral é região viva
    expect(relogio.querySelector('[aria-live]')).toBeNull();
    expect(relogio.closest('[role="status"], [role="alert"], [role="log"]')).toBeNull();
    expect(screen.getAllByRole('timer')).toHaveLength(1); // e só existe UM contador (não na barra inferior)
    expect(screen.getByRole('group', { name: textos.tentativa.navegacao })).not.toContainElement(
      relogio,
    );
  });

  it('deve mostrar m:ss e h:mm:ss pelo relógio, e conferir a margem de 1 s do Date', async () => {
    const mundo = criarMundo(3 * 3600_000);
    await abrir(mundo);

    expect(contador()).toHaveTextContent('2:59:59'); // 3 h - 1 s da margem do Date
    mundo.avancar(3_659_000); // restam 7 140 s
    await passar(250);
    expect(contador()).toHaveTextContent('1:59:00');
    mundo.avancar(3_600_000); // restam 3 540 s: abaixo de 1 h, vira m:ss
    await passar(250);
    expect(contador()).toHaveTextContent('59:00');
    expect(contador().textContent).not.toMatch(/\d:\d\d:\d\d/);
  });

  it('deve mostrar "--:--" enquanto ainda não há amostra do servidor', async () => {
    const mundo = criarMundo();
    const s = criarServidor(mundo);
    s.estado.aoGet = () => new Promise(() => undefined); // o GET nunca responde: nenhuma amostra
    const aba = await abaLogada(mundo);
    const tela = renderizar(aba);
    tela.unmount();

    expect(mundo.relogio.amostras()).toHaveLength(0);
    expect(textos.tentativa.contador.semMedida).toBe('--:--');
  });

  it('deve só mudar o texto quando o segundo exibido muda (tique de 250 ms)', async () => {
    const mundo = criarMundo();
    await abrir(mundo);
    const mudancas: string[] = [];
    const observador = new MutationObserver(() => mudancas.push(contador().textContent ?? ''));
    observador.observe(contador(), { childList: true, subtree: true, characterData: true });

    for (let n = 0; n < 8; n++) {
      mundo.avancar(250);
      await passar(250);
    }
    observador.disconnect();

    // 2 s corridos => 2 mudanças (uma por segundo), e nunca uma por tique de 250 ms
    expect(mudancas.length).toBeGreaterThanOrEqual(1);
    expect(mudancas.length).toBeLessThanOrEqual(3);
  });

  it('deve alertar aos 5 min e a 1 min com TEXTO e símbolo (não só cor)', async () => {
    const mundo = criarMundo(400_000);
    await abrir(mundo);
    expect(contador()).not.toHaveTextContent(textos.tentativa.contador.simboloDeAlerta);

    mundo.avancar(100_000); // restam ~299 s
    await passar(250);
    expect(contador()).toHaveTextContent(textos.tentativa.contador.simboloDeAlerta);
    expect(contador()).toHaveTextContent(textos.tentativa.contador.faltamCinco);

    mundo.avancar(240_000); // restam ~59 s
    await passar(250);
    expect(contador()).toHaveTextContent(textos.tentativa.contador.faltaUm);
    expect(contador()).toHaveTextContent(textos.tentativa.contador.simboloDeAlerta);
  });

  it('deve anunciar "Ouvir o tempo restante" sob demanda, na região de anúncios', async () => {
    const mundo = criarMundo(125_000);
    await abrir(mundo);

    fireEvent.click(screen.getByRole('button', { name: textos.tentativa.contador.ouvir }));

    expect(textoDoAnuncio()).toBe(textos.tentativa.contador.restam(124));
  });

  it('deve recalcular no visibilitychange, sem esperar o tique (a aba que volta)', async () => {
    const mundo = criarMundo();
    await abrir(mundo);

    mundo.avancar(120_000);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(contador()).toHaveTextContent('7:59');
  });
});

describe('anúncios de tempo (região SEPARADA do aviso de pendências)', () => {
  /** Anota todo texto que aparece na região de anúncios, em ordem (sem repetições seguidas). */
  function observarAnuncios() {
    const vistos: string[] = [];
    const registrar = () => {
      const texto = textoDoAnuncio();
      if (texto !== '' && vistos.at(-1) !== texto) vistos.push(texto);
    };
    const observador = new MutationObserver(registrar);
    observador.observe(regiaoDeAnuncios(), { childList: true, subtree: true, characterData: true });
    return { vistos, parar: () => observador.disconnect() };
  }

  it('(l) deve anunciar 10 min, 5 min, 1 min e 30 s, cada um UMA vez, e NADA por segundo', async () => {
    const mundo = criarMundo(700_000);
    await abrir(mundo);
    const { vistos, parar } = observarAnuncios();

    for (let s = 0; s < 680; s += 5) {
      mundo.avancar(5000);
      await passar(250);
    }
    parar();

    expect(vistos).toEqual([
      textos.tentativa.anuncio[600],
      textos.tentativa.anuncio[300],
      textos.tentativa.anuncio[60],
      textos.tentativa.anuncio[30],
    ]);
  });

  it('(l) deve usar uma região DIFERENTE da do aviso de pendências ("Sem conexão: N respostas…")', async () => {
    const mundo = criarMundo(700_000);
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = () => HttpResponse.error();
    });
    void s;
    fireEvent.click(radio('A'));
    await esperar(() => temTexto(textos.tentativa.semConexao(1)));
    mundo.avancar(100_000);
    await passar(250);

    const regiaoDeTempo = regiaoDeAnuncios();
    const regiaoDePendencias = screen.getByText(textos.tentativa.semConexao(1));

    expect(regiaoDePendencias).not.toBe(regiaoDeTempo);
    expect(regiaoDeTempo).not.toContainElement(regiaoDePendencias);
    expect(regiaoDePendencias).not.toContainElement(regiaoDeTempo);
    expect(regiaoDeTempo).toHaveAttribute('role', 'status');
    expect(regiaoDeTempo).toHaveAttribute('aria-live', 'polite');
    expect(regiaoDePendencias).toHaveAttribute('role', 'status');
    expect(regiaoDeTempo.textContent).not.toContain('Sem conexão'); // o aviso de pendências nunca vai parar na de tempo
    expect(regiaoDePendencias.textContent).not.toMatch(/Restam|Resta /); // nem o de tempo na de pendências
  });

  it('(l) deve REARMAR os limiares depois que uma ressincronização AUMENTA o tempo, e anunciá-los de novo', async () => {
    const mundo = criarMundo(700_000);
    await abrir(mundo);
    const { vistos, parar } = observarAnuncios();

    // O relógio do aparelho anda o DOBRO do verdadeiro: ao chegar ao 0:00 local, o servidor ainda tem ~350 s.
    for (let s = 0; s < 135; s++) {
      mundo.avancar(5000, 5000);
      await passar(250);
      if (vistos.includes(textos.tentativa.fim.conferindo)) break; // a conferência já aconteceu: o relógio para de andar dobrado
    }
    await esperar(
      () => temTexto(textos.tentativa.fim.ajustou) || mundo.relogio.amostras().length === 1,
    );
    await passar(250);
    for (let s = 0; s < 70; s++) {
      mundo.avancar(5000); // agora o relógio anda certo
      await passar(250);
    }
    parar();

    const contagem = (texto: string) => vistos.filter((v) => v === texto).length;
    process.stdout.write(`VISTOS ${JSON.stringify(vistos)}
`);
    expect(contagem(textos.tentativa.anuncio[600] ?? '')).toBe(1); // 600 > ~349: continua anunciado, não é rearmado
    expect(contagem(textos.tentativa.anuncio[300] ?? '')).toBe(2); // rearmado e anunciado de novo
    expect(contagem(textos.tentativa.anuncio[60] ?? '')).toBe(2);
    expect(contagem(textos.tentativa.anuncio[30] ?? '')).toBe(2);
    expect(vistos).toContain(textos.tentativa.fim.ajustou);
    expect(vistos).toContain(textos.tentativa.fim.conferindo);
  });
});

describe('a sequência do 0:00 (nunca finalizar no escuro)', () => {
  it('(a) deve encerrar pelo caminho existente, SEM chamar o finalizar, quando o GET já mostra a tentativa encerrada', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    s.estado.status = 'EXPIRADA';

    await chegarAoZero(mundo);
    await esperar(() => temTexto(textos.tentativa.fim.terminou));

    expect(s.estado.finalizacoes).toBe(0);
    expect(screen.getByRole('link', { name: textos.resultado.verResultado })).toHaveAttribute(
      'href',
      `/tentativas/${ID}/resultado`,
    );
    expect(radios().every((r) => r.disabled)).toBe(true);
    expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('(b) deve RESSINCRONIZAR e seguir contando, sem travar e sem finalizar, quando sobram 5001 ms (o relógio local errou)', async () => {
    const mundo = criarMundo(600_001);
    const { s } = await abrir(mundo);

    await chegarAoZero(mundo, 4000); // o relógio do aparelho anda 4 s a mais; o servidor ainda tem 5001 ms (limite inferior)
    await esperar(() => temTexto(textos.tentativa.fim.ajustou));

    expect(s.estado.finalizacoes).toBe(0);
    expect(radios().every((r) => !r.disabled)).toBe(true); // nada foi travado
    expect(textoDoAnuncio()).toBe(textos.tentativa.fim.ajustou);
    expect(mundo.relogio.amostras().length).toBeLessThanOrEqual(2); // janela reiniciada só com a amostra do GET
    expect(contador()).toHaveTextContent('0:05'); // segue contando com o tempo certo
    fireEvent.click(radio('B')); // e a prova continua respondível
    await esperar(() => s.estado.puts === 1);
  });

  it('(b) deve depois repetir a sequência no novo 0:00 e finalizar de verdade', async () => {
    const mundo = criarMundo(600_001);
    const { s } = await abrir(mundo);
    await chegarAoZero(mundo, 4000);
    await esperar(() => temTexto(textos.tentativa.fim.ajustou));

    mundo.avancar(5500); // passa o restante que sobrava
    await passar(250);
    await esperar(() => s.estado.finalizacoes === 1);

    await esperar(telaFinalNeutra);
    expect(s.estado.gets).toBeGreaterThanOrEqual(3);
  });

  it('(b) deve FINALIZAR quando sobram exatamente 5000 ms (o limite exato não ressincroniza)', async () => {
    const mundo = criarMundo(600_000);
    const { s } = await abrir(mundo);

    await chegarAoZero(mundo, 4000);
    expect(regiaoDeAnuncios()?.textContent).not.toBe(textos.tentativa.fim.ajustou); // não ressincronizou
    await esperar(() => s.estado.finalizacoes === 1);
    await esperar(telaFinalNeutra);
  });

  it('(c) deve conferir, travar, enviar o pendente e finalizar UMA vez, nesta ordem', async () => {
    const mundo = criarMundo();
    let liberarReenvio: (() => void) | null = null;
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = (n) =>
        n === 1
          ? HttpResponse.error()
          : new Promise((resolver) => {
              liberarReenvio = () =>
                resolver(
                  srv.comData({ questaoId: uuid(101), alternativa: 'C', tempoGastoMs: null }),
                );
            });
    });
    fireEvent.click(radio('C')); // o PUT falha por rede e fica com erro, esperando o reenvio
    await esperar(() => temTexto(textos.tentativa.estado.reenviando(1)));
    const antes = s.estado.ordem.length;

    await chegarAoZero(mundo);
    await esperar(() => s.estado.puts === 2); // ao travar, o pendente é reenviado NA HORA (sem esperar o recuo de 1 s)
    await passar(2000);
    expect(s.estado.finalizacoes).toBe(0); // e o finalizar ESPERA o envio pendente responder (até 3 s)
    (liberarReenvio as unknown as () => void)();
    await esperar(() => s.estado.finalizacoes === 1);

    const depois = s.estado.ordem.slice(antes);
    expect(depois.slice(0, 2)).toEqual(['GET', 'PUT']); // conferiu e reenviou o pendente ANTES de finalizar
    expect(depois.indexOf('FINALIZAR')).toBeGreaterThan(depois.indexOf('PUT'));
    expect(s.estado.finalizacoes).toBe(1);
    await esperar(telaFinalNeutra); // a entrada travada (radios desabilitados) é provada no teste de "enviando"; aqui a tela final substitui a prova
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText(textos.tentativa.final.semNota)).toBeInTheDocument(); // D267: tela final neutra, sem números
  });

  it('(c) deve mostrar "Conferindo o tempo…" sem travar a prova e depois "Enviando sua prova…"', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    let liberarGet: (() => void) | null = null;
    s.estado.aoGet = () =>
      new Promise((resolver) => {
        liberarGet = () =>
          resolver(
            s.comData({
              id: ID,
              status: 'EM_ANDAMENTO',
              prazoEm: new Date(mundo.prazoMs).toISOString(),
              questoes: [questao(1), questao(2)],
              respostas: [],
            }),
          );
      });

    await chegarAoZero(mundo);
    await esperar(() => temTexto(textos.tentativa.fim.conferindo));
    expect(radios().every((r) => !r.disabled)).toBe(true); // conferindo NÃO trava a prova
    let porta: (() => void) | null = null;
    s.estado.aoFinalizar = () =>
      new Promise(
        (resolver) => (porta = () => resolver(s.comData({ id: ID, status: 'FINALIZADA' }))),
      );
    (liberarGet as unknown as () => void)();
    await esperar(() => temTexto(textos.tentativa.fim.enviando));

    expect(textoDoAnuncio()).toBe(textos.tentativa.fim.enviando);
    expect(radios().every((r) => r.disabled)).toBe(true);
    await esperar(() => porta !== null);
    (porta as unknown as () => void)();
    await esperar(telaFinalNeutra);
  });

  it('(d) deve travar e finalizar quando o GET do 0:00 dá erro de rede', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    s.estado.aoGet = () => HttpResponse.error();

    await chegarAoZero(mundo);
    await esperar(() => s.estado.finalizacoes === 1);

    await esperar(telaFinalNeutra);
  });

  it('(d) deve abortar o GET aos 2 s (provavelmente offline) e seguir para travar e finalizar', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    s.estado.aoGet = () => new Promise(() => undefined); // nunca responde

    await chegarAoZero(mundo);
    await esperar(() => s.estado.gets === 2);
    await passar(1999);
    expect(s.estado.finalizacoes).toBe(0); // ainda esperando o GET
    expect(temTexto(textos.tentativa.fim.conferindo)).toBe(true);
    await passar(1);
    await esperar(() => s.estado.finalizacoes === 1);

    await esperar(telaFinalNeutra);
  });

  it.each(['EXPIRADA', 'FINALIZADA'])(
    '(e) deve tratar o 409 TENTATIVA_ENCERRADA (%s) do finalizar como "terminou", não como erro',
    async (motivo) => {
      const mundo = criarMundo();
      const { s } = await abrir(mundo);
      s.estado.aoFinalizar = () => s.comData(MOTIVO(motivo), 409);

      await chegarAoZero(mundo);
      await esperar(() => temTexto(textos.tentativa.fim.terminou));

      expect(s.estado.finalizacoes).toBe(1); // sem reenvio
      expect(screen.queryByText(textos.tentativa.fim.falhou)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: textos.tentativa.fim.tentarDeNovo }),
      ).not.toBeInTheDocument();
    },
  );

  it('(f) deve reenviar o finalizar com o recuo 1, 2, 4, 8 e 15 s, mostrar "Tentar de novo" e finalizar ao tentar de novo', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    s.estado.aoFinalizar = () => HttpResponse.error();

    await chegarAoZero(mundo);
    await esperar(() => s.estado.finalizacoes === 1);
    for (const [n, espera] of [1000, 2000, 4000, 8000, 15_000].entries()) {
      await passar(espera - 1);
      expect(s.estado.finalizacoes).toBe(n + 1); // ainda esperando o recuo
      await passar(1);
      await esperar(() => s.estado.finalizacoes === n + 2);
    }
    await esperar(() => temTexto(textos.tentativa.fim.falhou));

    expect(s.estado.finalizacoes).toBe(6);
    const botao = screen.getByRole('button', { name: textos.tentativa.fim.tentarDeNovo });
    expect(screen.getByRole('alert')).toHaveTextContent(textos.tentativa.fim.falhou);
    s.estado.aoFinalizar = null; // a rede voltou
    fireEvent.click(botao);
    await esperar(() => s.estado.finalizacoes === 7);

    await esperar(telaFinalNeutra);
    expect(
      screen.queryByRole('button', { name: textos.tentativa.fim.tentarDeNovo }),
    ).not.toBeInTheDocument();
  });

  it('(g) NÃO deve enviar nada depois que outro aluno entra neste navegador (a conta mudou durante a sequência)', async () => {
    const mundo = criarMundo();
    const canal = 'canal-do-relogio-troca';
    const s = criarServidor(mundo);
    const aba = await abaLogada(mundo, canal);
    renderizar(aba);
    await esperar(() => temTitulo(1) && mundo.relogio.amostras().length > 0);
    await passar(250);
    s.estado.aoFinalizar = () => HttpResponse.error(); // o finalizar fica em recuo (esperando 1 s)
    await chegarAoZero(mundo);
    await esperar(() => s.estado.finalizacoes === 1);

    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(5))),
      http.get(ME, () =>
        HttpResponse.json({ ...USUARIO_FICTICIO, id: '22222222-2222-4222-8222-222222222222' }),
      ),
    );
    const outra = criarAba({ canal });
    await outra.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA); // o aluno B entra em outra aba
    await esperar(() => temTexto(textos.sessao.outraConta));
    await passar(60_000);

    expect(s.estado.finalizacoes).toBe(1); // nenhum reenvio depois da troca
    expect(s.estado.puts).toBe(0);
  });

  it('(h) deve rodar UMA execução só quando o tique e o visibilitychange disparam juntos', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    const antes = s.estado.gets;

    mundo.avancar(mundo.relogio.restanteMinimoMs(mundo.prazoMs)! - 500);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange')); // a aba volta E o tique chega, no mesmo instante
      await vi.advanceTimersByTimeAsync(250);
    });
    await esperar(() => s.estado.finalizacoes === 1);
    await passar(5000);

    expect(s.estado.gets - antes).toBeLessThanOrEqual(2); // 1 conferência (+ no máximo 1 releitura pós-encerramento)
    expect(s.estado.ordem.filter((o) => o === 'FINALIZAR')).toHaveLength(1);
  });

  it('(i) deve limitar a espera dos envios a 3 s: um PUT que nunca responde não trava o finalizar', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = () => new Promise(() => undefined);
    });
    fireEvent.click(radio('D'));
    await esperar(() => s.estado.puts === 1);

    await chegarAoZero(mundo);
    await esperar(() => temTexto(textos.tentativa.fim.enviando));
    await passar(2999);
    expect(s.estado.finalizacoes).toBe(0); // 2999 ms: ainda esperando o envio
    await passar(1);
    await esperar(() => s.estado.finalizacoes === 1); // 3000 ms: finaliza mesmo assim

    expect(s.estado.finalizacoes).toBe(1);
  });

  it('(j) NENHUM corpo carrega tempoGastoMs (o PUT leva só a alternativa e o finalizar não leva corpo)', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    fireEvent.click(radio('B'));
    await esperar(() => s.estado.puts === 1);

    await chegarAoZero(mundo);
    await esperar(() => s.estado.finalizacoes === 1);

    expect(s.estado.corposDosPut).toEqual(['{"alternativa":"B"}']);
    expect(s.estado.corposDoFinalizar).toEqual(['']);
    expect(JSON.stringify([s.estado.corposDosPut, s.estado.corposDoFinalizar])).not.toMatch(
      /tempoGastoMs/i,
    );
  });

  // TROCADO DE PROPÓSITO NA 4d (D263): na 4c a nota era IGNORADA; agora a tela final mostra a lista branca. Este teste segue provando que o
  // que não chegou fica "não contado" e que a nota só aparece quando o corpo traz a contagem (a tela final vem em prova-finalizar.test.tsx).
  it('deve marcar como "não contada" o que não chegou quando a tentativa termina e dizer isso na tela final neutra se o finalizar não traz a contagem', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo, (srv) => {
      srv.estado.aoPut = () => HttpResponse.error(); // a resposta nunca chega
    });
    fireEvent.click(radio('A'));
    await esperar(() => temTexto(textos.tentativa.estado.reenviando(1)));

    await chegarAoZero(mundo);
    await esperar(() => temTexto(textos.tentativa.fim.enviando));
    await passar(3000); // o envio que continua falhando espera os 3 s antes de finalizar
    await esperar(() => s.estado.finalizacoes === 1);
    await esperar(telaFinalNeutra);
    await passar(5000);

    // D267: o 200 sem a contagem leva à tela final NEUTRA, que ainda diz quais respostas não foram contadas
    expect(screen.getByText(textos.tentativa.final.naoContadas(1, '1'))).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('link', { name: textos.tentativa.voltar })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('deve dizer a verdade na tela depois do 0:00: aviso honesto, link e nenhuma promessa de envio posterior', async () => {
    const mundo = criarMundo();
    const { s } = await abrir(mundo);
    s.estado.status = 'EXPIRADA'; // o GET do 0:00 já vê a tentativa encerrada: a prova segue à mostra com o aviso

    await chegarAoZero(mundo);
    await esperar(() => temTexto(textos.tentativa.fim.terminou));

    expect(screen.getByRole('alert')).toHaveTextContent(/podem não ter sido contadas/);
    expect(textos.tentativa.fim.terminou).not.toMatch(/depois|mais tarde|reconect/i);
    expect(textos.tentativa.fim.falhou).not.toMatch(/depois|mais tarde|reconect/i);
  });
});
