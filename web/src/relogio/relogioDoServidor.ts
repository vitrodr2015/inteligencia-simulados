// O RELÓGIO (D258). Módulo próprio e PURO, com relógio local injetável: é o único lugar que decide quanto tempo resta a uma
// tentativa. Quem decide o prazo é o servidor (instante de chegada, D5 e D207); este módulo só ESTIMA, para exibir, e a regra de
// ouro é: o contador NUNCA mostra mais tempo do que o aluno tem. Mostrar um pouco menos é aceitável.
//
// Cada resposta da API gera uma AMOSTRA: `s` = instante do ENVIO do pedido e `r` = o do recebimento (relógio monotônico, e o de
// parede só para cobrir o aparelho dormindo), e `D` = o cabeçalho `Date` do servidor (truncado em SEGUNDOS, D221).
//   - O servidor gerou a resposta em algum instante de [s, r] e o relógio dele marcava, então, um valor em [D, D + 1000).
//   - Limite SUPERIOR do relógio do servidor agora (t):  D + 1000 + (t - s).   Usa-se o instante de ENVIO s, nunca o de recebimento.
//   - Tempo restante (limite INFERIOR) = prazoEm - (D + 1000) - (t - s).
// A estimativa é a MENOR entre as amostras da janela (as últimas 5, sem as de RTT acima de 5 s).

/** O relógio da máquina. Injetável: os testes o controlam; no app é `performance.now` e `Date.now`. */
export interface RelogioLocal {
  /** Monotônico, em ms (não anda para trás com o ajuste do relógio de parede). */
  mono(): number;
  /** Relógio de parede, em ms (cobre o aparelho dormindo e a aba congelada, onde o monotônico pode parar). */
  parede(): number;
}

export const relogioDoNavegador: RelogioLocal = {
  mono: () => performance.now(),
  parede: () => Date.now(),
};

export interface Amostra {
  readonly enviadoMono: number;
  readonly enviadoParede: number;
  readonly recebidoMono: number;
  /** O `Date` do servidor, em ms desde 1970 (truncado em segundos pelo próprio servidor). */
  readonly dataDoServidorMs: number;
}

/** As últimas amostras que valem. */
export const MAXIMO_DE_AMOSTRAS = 5;
/** Amostra com viagem de ida e volta acima disto é descartada (limite inferior frouxo demais). */
export const RTT_MAXIMO_MS = 5000;
/** O `Date` vem truncado em segundos: o relógio do servidor, ao gerar a resposta, estava em [D, D + 1000). */
export const MARGEM_DO_DATE_MS = 1000;

/** `Date` do servidor em ms, ou null se faltar ou não for uma data válida. */
export function lerDataDoServidor(cabecalho: string | null): number | null {
  if (cabecalho === null) return null;
  const valor = Date.parse(cabecalho);
  return Number.isFinite(valor) ? valor : null;
}

/** Monta a amostra de uma resposta. null (e a amostra é ignorada) se o `Date` não vale ou o RTT é negativo ou alto demais. */
export function criarAmostra(
  enviadoMono: number,
  enviadoParede: number,
  recebidoMono: number,
  cabecalhoDate: string | null,
): Amostra | null {
  const dataDoServidorMs = lerDataDoServidor(cabecalhoDate);
  if (dataDoServidorMs === null) return null;
  const rtt = recebidoMono - enviadoMono;
  if (!(rtt >= 0) || rtt > RTT_MAXIMO_MS) return null;
  return { enviadoMono, enviadoParede, recebidoMono, dataDoServidorMs };
}

/**
 * Tempo decorrido desde o ENVIO da amostra: o MAIOR entre o do monotônico e o do relógio de parede, com piso 0. Assim o aparelho
 * que dormiu (monotônico parado) não "ganha" tempo, e um ajuste do relógio de parede para trás não desfaz o que já passou.
 */
export function decorridoMs(amostra: Amostra, agora: RelogioLocal): number {
  return Math.max(0, agora.mono() - amostra.enviadoMono, agora.parede() - amostra.enviadoParede);
}

/** O limite INFERIOR do tempo restante (ms) segundo UMA amostra. Pode ser negativo. */
export function restanteMinimoDaAmostra(
  prazoMs: number,
  amostra: Amostra,
  agora: RelogioLocal,
): number {
  return prazoMs - (amostra.dataDoServidorMs + MARGEM_DO_DATE_MS) - decorridoMs(amostra, agora);
}

/** A MENOR estimativa entre as amostras (a mais pessimista); null se não há amostra. Pode ser negativa. */
export function restanteMinimoMs(
  prazoMs: number,
  amostras: readonly Amostra[],
  agora: RelogioLocal,
): number | null {
  if (amostras.length === 0) return null;
  return Math.min(...amostras.map((amostra) => restanteMinimoDaAmostra(prazoMs, amostra, agora)));
}

export interface OpcoesDoRelogio {
  relogio?: RelogioLocal;
  maximoDeAmostras?: number;
}

/** O relógio do servidor de UMA aba: guarda a janela de amostras e as devolve, com o tempo restante, ao contador. */
export function criarRelogioDoServidor(opcoes: OpcoesDoRelogio = {}) {
  const local = opcoes.relogio ?? relogioDoNavegador;
  const maximo = opcoes.maximoDeAmostras ?? MAXIMO_DE_AMOSTRAS;
  let janela: Amostra[] = [];
  let versao = 0;
  const ouvintes = new Set<() => void>();
  const envios = new WeakMap<Request, { mono: number; parede: number }>();

  function avisar() {
    versao += 1;
    for (const ouvinte of [...ouvintes]) ouvinte();
  }

  function registrar(amostra: Amostra | null) {
    if (amostra === null) return;
    janela = [...janela, amostra].slice(-maximo);
    avisar();
  }

  return {
    local,
    mono: () => local.mono(),
    parede: () => local.parede(),

    /** Gancho do middleware do cliente: anota o instante do ENVIO de cada pedido. É o único lugar que lê o envio. */
    aoEnviar(pedido: Request) {
      envios.set(pedido, { mono: local.mono(), parede: local.parede() });
    },

    /** Gancho do middleware do cliente: transforma cada resposta numa amostra (se o `Date` valer). */
    aoReceber(pedido: Request, resposta: Response) {
      const envio = envios.get(pedido);
      if (envio === undefined) return;
      envios.delete(pedido);
      registrar(criarAmostra(envio.mono, envio.parede, local.mono(), resposta.headers.get('Date')));
    },

    /** Para quem mede a própria chamada (o GET do 0:00): anota o envio e devolve a função que fecha a amostra com a resposta. */
    medir() {
      const mono = local.mono();
      const parede = local.parede();
      return (resposta: Response): Amostra | null =>
        criarAmostra(mono, parede, local.mono(), resposta.headers.get('Date'));
    },

    registrar,

    /** Uma ressincronização do 0:00: a janela passa a ter SÓ esta amostra. */
    reiniciarCom(amostra: Amostra | null) {
      if (amostra === null) return;
      janela = [amostra];
      avisar();
    },

    amostras: (): readonly Amostra[] => janela,

    /** O limite inferior do restante de uma tentativa (ms), ou null se ainda não há amostra. */
    restanteMinimoMs: (prazoMs: number): number | null => restanteMinimoMs(prazoMs, janela, local),

    obterVersao: () => versao,
    ouvir(aoMudar: () => void) {
      ouvintes.add(aoMudar);
      return () => ouvintes.delete(aoMudar);
    },
  };
}

export type RelogioDoServidor = ReturnType<typeof criarRelogioDoServidor>;
