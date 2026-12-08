import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decidirAnuncio, LIMIARES_DE_ANUNCIO_S } from '../relogio/anuncios';
import { formatarRestante } from '../relogio/formato';
import {
  criarAmostra,
  criarRelogioDoServidor,
  decorridoMs,
  lerDataDoServidor,
  MAXIMO_DE_AMOSTRAS,
  restanteMinimoDaAmostra,
  restanteMinimoMs,
  RTT_MAXIMO_MS,
  type Amostra,
  type RelogioLocal,
} from '../relogio/relogioDoServidor';
import { criarTempoRestante } from '../relogio/tempoRestante';

// O relógio (D258): limite INFERIOR do tempo restante, a partir do instante de ENVIO e do `Date` (truncado) do servidor.

const gmt = (ms: number) => new Date(ms).toUTCString();

/** Um relógio local controlável. */
function relogioDeTeste(mono = 1000, parede = 1_700_000_000_000) {
  const estado = { mono, parede };
  const local: RelogioLocal = { mono: () => estado.mono, parede: () => estado.parede };
  return {
    estado,
    local,
    avancar(ms: number) {
      estado.mono += ms;
      estado.parede += ms;
    },
  };
}

const amostra = (extra: Partial<Amostra> = {}): Amostra => ({
  enviadoMono: 0,
  enviadoParede: 0,
  recebidoMono: 100,
  dataDoServidorMs: 10_000,
  ...extra,
});

describe('amostra do relógio', () => {
  it('deve ler o Date do servidor e ignorar o que não é data', () => {
    expect(lerDataDoServidor('Sun, 06 Nov 1994 08:49:37 GMT')).toBe(
      Date.UTC(1994, 10, 6, 8, 49, 37),
    );
    expect(lerDataDoServidor(null)).toBeNull();
    expect(lerDataDoServidor('')).toBeNull();
    expect(lerDataDoServidor('ontem')).toBeNull();
  });

  it('deve criar a amostra com o ENVIO, o recebimento e o Date, e descartar a que não vale', () => {
    expect(criarAmostra(10, 20, 110, gmt(5000))).toEqual({
      enviadoMono: 10,
      enviadoParede: 20,
      recebidoMono: 110,
      dataDoServidorMs: 5000,
    });
    expect(criarAmostra(10, 20, 110, null)).toBeNull(); // sem Date: ignora
    expect(criarAmostra(10, 20, 110, 'lixo')).toBeNull();
    expect(criarAmostra(100, 0, 50, gmt(5000))).toBeNull(); // RTT negativo
    expect(criarAmostra(0, 0, RTT_MAXIMO_MS, gmt(5000))).not.toBeNull(); // exatamente 5 s ainda vale
    expect(criarAmostra(0, 0, RTT_MAXIMO_MS + 1, gmt(5000))).toBeNull(); // acima de 5 s: descarta
  });
});

describe('tempo restante (limite inferior)', () => {
  const agora = (mono: number, parede = mono): RelogioLocal => ({
    mono: () => mono,
    parede: () => parede,
  });

  it('deve calcular prazo - (D + 1000) - (t - s)', () => {
    const a = amostra({ enviadoMono: 0, dataDoServidorMs: 10_000 });

    expect(restanteMinimoDaAmostra(100_000, a, agora(3000))).toBe(100_000 - 11_000 - 3000);
  });

  it('deve usar o instante de ENVIO e NÃO o de recebimento', () => {
    const a = amostra({ enviadoMono: 0, recebidoMono: 3000, dataDoServidorMs: 10_000 });

    // Se usasse o recebimento, o decorrido a 3000 seria 0 e o restante 89 000; com o envio, são 86 000.
    expect(restanteMinimoDaAmostra(100_000, a, agora(3000))).toBe(86_000);
  });

  it('deve somar a margem de 1000 ms do Date truncado (D + 1000, nunca só D)', () => {
    const a = amostra({ enviadoMono: 0, dataDoServidorMs: 10_000 });

    expect(restanteMinimoDaAmostra(100_000, a, agora(0))).toBe(89_000); // e não 90 000
  });

  it('deve ficar com a MENOR estimativa entre as amostras', () => {
    const cedo = amostra({ enviadoMono: 0, dataDoServidorMs: 10_000 });
    const tarde = amostra({ enviadoMono: 4000, dataDoServidorMs: 14_000 });
    const t = agora(5000);

    const minima = restanteMinimoMs(100_000, [cedo, tarde], t);

    expect(minima).toBe(
      Math.min(
        restanteMinimoDaAmostra(100_000, cedo, t),
        restanteMinimoDaAmostra(100_000, tarde, t),
      ),
    );
    // Uma amostra "otimista" (Date adiantado para trás) nunca puxa a estimativa para cima.
    const otimista = amostra({ enviadoMono: 4000, dataDoServidorMs: 3000 });
    expect(restanteMinimoMs(100_000, [cedo, otimista], t)).toBe(
      Math.min(...[cedo, otimista].map((x) => restanteMinimoDaAmostra(100_000, x, t))),
    );
    expect((minima ?? 0) <= restanteMinimoDaAmostra(100_000, cedo, t)).toBe(true);
    expect(restanteMinimoMs(100_000, [], t)).toBeNull();
  });

  it('deve contar o decorrido pelo MAIOR entre o monotônico e o relógio de parede, com piso 0', () => {
    const a = amostra({ enviadoMono: 1000, enviadoParede: 50_000 });

    expect(decorridoMs(a, agora(4000, 50_500))).toBe(3000); // monotônico maior
    expect(decorridoMs(a, agora(1200, 60_000))).toBe(10_000); // aparelho dormiu: o de parede conta
    expect(decorridoMs(a, agora(500, 40_000))).toBe(0); // os dois para trás: piso 0
    expect(decorridoMs(a, agora(1000, 50_000))).toBe(0);
  });

  it('deve cobrir o aparelho dormindo: a parede avança e o monotônico fica parado', () => {
    const r = relogioDeTeste();
    const relogio = criarRelogioDoServidor({ relogio: r.local });
    const prazo = r.estado.parede + 600_000;
    relogio.registrar(
      criarAmostra(r.estado.mono, r.estado.parede, r.estado.mono + 50, gmt(r.estado.parede)),
    );

    r.estado.parede += 300_000; // dormiu 5 minutos: só a parede andou

    expect(relogio.restanteMinimoMs(prazo)).toBeLessThanOrEqual(600_000 - 300_000);
  });
});

describe('janela de amostras', () => {
  it('deve guardar só as últimas 5 e descartar as de RTT acima de 5 s', () => {
    const r = relogioDeTeste();
    const relogio = criarRelogioDoServidor({ relogio: r.local });
    for (let n = 0; n < 8; n++) {
      relogio.registrar(criarAmostra(n * 10, n * 10, n * 10 + 5, gmt(1000 * n)));
    }
    relogio.registrar(criarAmostra(0, 0, RTT_MAXIMO_MS + 1, gmt(0))); // descartada

    expect(MAXIMO_DE_AMOSTRAS).toBe(5);
    expect(relogio.amostras()).toHaveLength(5);
    expect(relogio.amostras().map((a) => a.dataDoServidorMs)).toEqual([
      3000, 4000, 5000, 6000, 7000,
    ]);
  });

  it('deve reiniciar a janela só com a amostra dada', () => {
    const relogio = criarRelogioDoServidor({ relogio: relogioDeTeste().local });
    for (let n = 0; n < 3; n++) relogio.registrar(amostra({ dataDoServidorMs: n * 1000 }));
    const nova = amostra({ dataDoServidorMs: 99_000 });

    relogio.reiniciarCom(nova);

    expect(relogio.amostras()).toEqual([nova]);
    relogio.reiniciarCom(null); // amostra inválida não apaga a janela
    expect(relogio.amostras()).toEqual([nova]);
  });

  it('deve avisar os ouvintes a cada amostra', () => {
    const relogio = criarRelogioDoServidor({ relogio: relogioDeTeste().local });
    const ouvinte = vi.fn();
    const parar = relogio.ouvir(ouvinte);

    relogio.registrar(amostra());
    relogio.registrar(null);

    expect(ouvinte).toHaveBeenCalledTimes(1);
    parar();
  });
});

describe('ganchos do middleware (o único lugar que lê o envio e o Date)', () => {
  it('deve anotar o ENVIO ao enviar e fechar a amostra com o Date ao receber', () => {
    const r = relogioDeTeste(1000, 5_000_000);
    const relogio = criarRelogioDoServidor({ relogio: r.local });
    const pedido = new Request('https://exemplo.invalid/x');
    relogio.aoEnviar(pedido);
    r.avancar(300);

    relogio.aoReceber(pedido, new Response('{}', { headers: { Date: gmt(4_000_000) } }));

    expect(relogio.amostras()).toEqual([
      {
        enviadoMono: 1000,
        enviadoParede: 5_000_000,
        recebidoMono: 1300,
        dataDoServidorMs: 4_000_000,
      },
    ]);
  });

  it('deve ignorar a resposta sem Date, com Date inválido ou de um pedido que não foi anotado', () => {
    const relogio = criarRelogioDoServidor({ relogio: relogioDeTeste().local });
    const a = new Request('https://exemplo.invalid/a');
    const b = new Request('https://exemplo.invalid/b');
    relogio.aoEnviar(a);
    relogio.aoEnviar(b);

    relogio.aoReceber(a, new Response('{}'));
    relogio.aoReceber(b, new Response('{}', { headers: { Date: 'lixo' } }));
    relogio.aoReceber(
      new Request('https://exemplo.invalid/c'),
      new Response('{}', { headers: { Date: gmt(1000) } }),
    );

    expect(relogio.amostras()).toEqual([]);
  });

  it('deve medir a própria chamada (o GET do 0:00): o envio é anotado ANTES e a amostra sai com o Date', () => {
    const r = relogioDeTeste(2000, 7_000_000);
    const relogio = criarRelogioDoServidor({ relogio: r.local });

    const fechar = relogio.medir();
    r.avancar(120);
    const medida = fechar(new Response('{}', { headers: { Date: gmt(6_000_000) } }));

    expect(medida).toEqual({
      enviadoMono: 2000,
      enviadoParede: 7_000_000,
      recebidoMono: 2120,
      dataDoServidorMs: 6_000_000,
    });
    expect(fechar(new Response('{}'))).toBeNull();
  });
});

describe('formato do contador', () => {
  it.each([
    [0, '0:00'],
    [5, '0:05'],
    [59, '0:59'],
    [60, '1:00'],
    [605, '10:05'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3661, '1:01:01'],
    [10_800, '3:00:00'],
    [-4, '0:00'],
    [61.9, '1:01'],
  ])('deve formatar %i s como %s', (segundos, esperado) => {
    expect(formatarRestante(segundos)).toBe(esperado);
  });
});

describe('anúncios de tempo', () => {
  it('deve anunciar cada limiar UMA vez, na ordem, e nada por segundo', () => {
    let anunciados: ReadonlySet<number> = new Set();
    const ouvidos: number[] = [];
    let primeira = true;
    for (let s = 700; s >= 0; s--) {
      const d = decidirAnuncio(s, anunciados, primeira);
      primeira = false;
      anunciados = d.anunciados;
      if (d.anunciar !== null) ouvidos.push(d.anunciar);
    }

    expect(ouvidos).toEqual([600, 300, 60, 30, 0]);
    expect(LIMIARES_DE_ANUNCIO_S).toEqual([600, 300, 60, 30, 0]);
  });

  it('não deve anunciar o que já tinha passado ao abrir a tela', () => {
    const d = decidirAnuncio(200, new Set(), true);

    expect(d.anunciar).toBeNull();
    expect([...d.anunciados].sort((a, b) => a - b)).toEqual([300, 600]);
    expect(decidirAnuncio(199, d.anunciados).anunciar).toBeNull();
    expect(decidirAnuncio(60, d.anunciados).anunciar).toBe(60);
  });

  it('deve anunciar só o mais próximo do fim quando vários limiares passam de uma vez (aparelho que dormiu)', () => {
    const d = decidirAnuncio(20, new Set(), false);

    expect(d.anunciar).toBe(30);
    expect(decidirAnuncio(19, d.anunciados).anunciar).toBeNull();
  });

  it('deve REARMAR os limiares abaixo do novo restante quando uma ressincronização aumenta o tempo', () => {
    let d = decidirAnuncio(700, new Set(), true);
    d = decidirAnuncio(299, d.anunciados); // 600 e 300 anunciados
    expect(d.anunciar).toBe(300);
    d = decidirAnuncio(280, d.anunciados);
    expect(d.anunciar).toBeNull();

    d = decidirAnuncio(450, d.anunciados); // o relógio foi ajustado: voltou a ter 7min30
    expect(d.anunciar).toBeNull();
    d = decidirAnuncio(299, d.anunciados);

    expect(d.anunciar).toBe(300); // o limiar de 5 min foi rearmado e vale de novo
  });
});

describe('armazenamento do tempo restante (para o contador)', () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] }),
  );
  afterEach(() => vi.useRealTimers());

  function montar(prazoEmMs = 600_000) {
    const r = relogioDeTeste(0, 1_000_000_000_000);
    const relogio = criarRelogioDoServidor({ relogio: r.local });
    relogio.registrar(criarAmostra(0, r.estado.parede, 0, gmt(r.estado.parede)));
    const prazo = r.estado.parede + prazoEmMs;
    return { r, relogio, prazo, tempo: criarTempoRestante(relogio, prazo) };
  }

  it('deve dar o restante em segundos INTEIROS PARA BAIXO (nunca mostra mais do que há)', () => {
    const { tempo } = montar();

    // prazo de 600 s, Date = o instante do envio (segundo exato): 600 s - 1 s da margem do Date = 599 s.
    expect(tempo.obter()).toBe(599);
  });

  it('deve atualizar a cada tique de 250 ms e só avisar quando o segundo exibido muda', () => {
    const { r, tempo } = montar();
    const aviso = vi.fn();
    const parar = tempo.assinar(aviso);
    expect(tempo.obter()).toBe(599);

    r.avancar(250); // 598,75 s: já é 598 (para baixo)
    vi.advanceTimersByTime(250);
    expect(tempo.obter()).toBe(598);
    expect(aviso).toHaveBeenCalledTimes(1);
    for (let n = 0; n < 3; n++) {
      r.avancar(250); // 598,50 / 598,25 / 598,00: o segundo exibido segue 598
      vi.advanceTimersByTime(250);
    }
    expect(aviso).toHaveBeenCalledTimes(1);
    r.avancar(250); // 597,75: muda
    vi.advanceTimersByTime(250);

    expect(tempo.obter()).toBe(597);
    expect(aviso).toHaveBeenCalledTimes(2);
    parar();
  });

  it('deve recalcular no visibilitychange (a aba que volta), sem esperar o tique', () => {
    const { r, tempo } = montar();
    const parar = tempo.assinar(() => undefined);
    const antes = tempo.obter() as number;

    r.avancar(90_000); // a aba ficou congelada
    document.dispatchEvent(new Event('visibilitychange'));

    expect(tempo.obter()).toBe(antes - 90);
    parar();
  });

  it('deve atualizar quando chega uma amostra nova (ressincronização)', () => {
    const { r, relogio, tempo } = montar();
    const parar = tempo.assinar(() => undefined);
    const antes = tempo.obter() as number;

    relogio.reiniciarCom(criarAmostra(0, r.estado.parede, 0, gmt(r.estado.parede - 20_000)));

    expect(tempo.obter()).toBe(antes + 20);
    parar();
  });

  it('deve chegar a 0 e ficar em 0 (nunca negativo) e dar null sem amostra ou sem prazo', () => {
    const { r, tempo } = montar(5000);
    const parar = tempo.assinar(() => undefined);

    r.avancar(10_000);
    vi.advanceTimersByTime(250);

    expect(tempo.obter()).toBe(0);
    parar();
    const semAmostra = criarTempoRestante(criarRelogioDoServidor({ relogio: r.local }), 1);
    expect(semAmostra.obter()).toBeNull();
    expect(criarTempoRestante(montar().relogio, null).obter()).toBeNull();
  });

  it('deve anunciar os limiares pelo mesmo armazenamento (e parar o tique quando ninguém ouve)', () => {
    const { r, tempo } = montar(61_000);
    const anuncios: number[] = [];
    const parar = tempo.aoAnunciar((limiar) => anuncios.push(limiar));

    r.avancar(1000);
    vi.advanceTimersByTime(250);
    expect(anuncios).toEqual([]); // abriu com ~59 s: 600 e 300 já tinham passado, e o 60 também
    r.avancar(30_000);
    vi.advanceTimersByTime(250);
    expect(anuncios).toEqual([30]);
    parar();
    expect(vi.getTimerCount()).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// TESTE DE PROPRIEDADE (D258): servidor simulado, relógio local deslocado e com deriva, latências assimétricas, Date truncado.
// ---------------------------------------------------------------------------------------------------------------------

/** Gerador pseudoaleatório SEMEADO e próprio (mulberry32): sem biblioteca, e a mesma sequência em toda execução. */
function mulberry32(semente: number) {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEMENTE = 20261208;
const CENARIOS = 2000;
const DERIVA_MAXIMA = 100e-6; // 100 ppm

interface Violacao {
  semente: number;
  cenario: number;
  regra: string;
  detalhe: Record<string, number>;
}

describe(`propriedade do relógio (semente ${SEMENTE}, ${CENARIOS} cenários)`, () => {
  it('deve NUNCA mostrar mais tempo do que o verdadeiro e errar por pouco para menos', () => {
    const aleatorio = mulberry32(SEMENTE);
    const violacoes: Violacao[] = [];
    let semAmostra = 0;
    let comDeriva = 0;
    let piorFalta = 0; // verdadeiro - estimado (ms), o pior observado
    let piorFaltaAlemDoLimite = -Infinity; // falta - (1000 + maior RTT da janela), o quanto sobra de folga no limite (b)
    let piorExcesso = -Infinity; // estimado - verdadeiro (deve ser <= 0 sem deriva)

    for (let cenario = 0; cenario < CENARIOS; cenario++) {
      const semDeriva = aleatorio() < 0.5;
      const derivaMono = semDeriva ? 0 : (aleatorio() * 2 - 1) * DERIVA_MAXIMA;
      const derivaParede = semDeriva ? 0 : (aleatorio() * 2 - 1) * DERIVA_MAXIMA;
      const desvioDaParede = (aleatorio() * 2 - 1) * 3_600_000; // relógio de parede deslocado em até ±1 h
      if (!semDeriva) comDeriva++;

      const inicio = 1_700_000_000_000 + Math.floor(aleatorio() * 1e9); // instante VERDADEIRO do início
      const duracao = 60_000 + aleatorio() * 10_800_000;
      const prazo = inicio + duracao; // o prazo, no relógio (verdadeiro) do servidor
      const monoNoInicio = aleatorio() * 1e7;

      const mono = (t: number) => monoNoInicio + (t - inicio) * (1 + derivaMono);
      const parede = (t: number) => inicio + desvioDaParede + (t - inicio) * (1 + derivaParede);

      const quantas = 1 + Math.floor(aleatorio() * 10);
      const envios = Array.from(
        { length: quantas },
        () => inicio + aleatorio() * duracao * 0.95,
      ).sort((a, b) => a - b);
      const registros = envios.map((envio) => {
        const ida = aleatorio() * 3000; // latência de ida e de volta, assimétricas
        const volta = aleatorio() * 3000;
        const carimbo = envio + ida; // o instante (verdadeiro) em que o servidor gerou a resposta
        return {
          envio,
          ida,
          volta,
          chegada: carimbo + volta,
          rtt: ida + volta,
          data: Math.floor(carimbo / 1000) * 1000,
        };
      });
      registros.sort((a, b) => a.chegada - b.chegada);

      let agoraVerdadeiro = inicio;
      const local: RelogioLocal = {
        mono: () => mono(agoraVerdadeiro),
        parede: () => parede(agoraVerdadeiro),
      };
      const relogio = criarRelogioDoServidor({ relogio: local });
      const aceitas: typeof registros = [];
      for (const r of registros) {
        const a = criarAmostra(mono(r.envio), parede(r.envio), mono(r.chegada), gmt(r.data));
        if (a !== null) aceitas.push(r);
        relogio.registrar(a);
      }
      const naJanela = aceitas.slice(-MAXIMO_DE_AMOSTRAS);
      if (naJanela.length === 0) {
        semAmostra++;
        continue;
      }

      const ultimaChegada = Math.max(...registros.map((r) => r.chegada));
      agoraVerdadeiro = ultimaChegada + aleatorio() * Math.max(1, prazo + 600_000 - ultimaChegada);
      const verdadeiro = prazo - agoraVerdadeiro; // pode ser negativo (consulta depois do prazo)
      const estimado = relogio.restanteMinimoMs(prazo) as number;
      const exibido = Math.floor(Math.max(0, estimado) / 1000) * 1000;

      const maiorDecorrido = Math.max(...naJanela.map((r) => agoraVerdadeiro - r.envio));
      const folgaDeDeriva = DERIVA_MAXIMA * maiorDecorrido * (semDeriva ? 0 : 1) + 1; // + 1 ms de arredondamento
      const maiorRtt = Math.max(...naJanela.map((r) => r.rtt));
      const falta = verdadeiro - estimado;
      piorFalta = Math.max(piorFalta, falta);
      piorFaltaAlemDoLimite = Math.max(piorFaltaAlemDoLimite, falta - (1000 + maiorRtt));
      piorExcesso = Math.max(piorExcesso, estimado - verdadeiro);

      const registrar = (regra: string, detalhe: Record<string, number>) =>
        violacoes.push({ semente: SEMENTE, cenario, regra, detalhe });
      // (a) o contador NUNCA excede o restante verdadeiro (sem deriva); com deriva, no máximo 100 ppm x decorrido.
      if (estimado > verdadeiro + folgaDeDeriva)
        registrar('a: estimado > verdadeiro', { estimado, verdadeiro, folgaDeDeriva });
      if (exibido > Math.max(0, verdadeiro) + folgaDeDeriva) {
        registrar('a: exibido > verdadeiro', { exibido, verdadeiro, folgaDeDeriva });
      }
      // (b) a falta (verdadeiro - exibido) é no máximo 1000 ms + o maior RTT da janela (+ deriva).
      if (falta > 1000 + maiorRtt + folgaDeDeriva) {
        registrar('b: falta > 1000 + maior RTT', { falta, maiorRtt, folgaDeDeriva });
      }
    }

    process.stdout.write(
      `    [propriedade] semente ${SEMENTE}: ${CENARIOS} cenários (${comDeriva} com deriva, ${semAmostra} sem amostra válida); ` +
        `pior falta ${Math.round(piorFalta)} ms; folga mínima do limite (b) ${Math.round(-piorFaltaAlemDoLimite)} ms; ` +
        `maior excesso ${Math.round(piorExcesso)} ms\n`,
    );
    expect(violacoes.slice(0, 3)).toEqual([]); // se falhar, a semente e o cenário vão no diff
    expect(semAmostra).toBeLessThan(CENARIOS / 10);
  });

  it('deve NUNCA mostrar mais tempo do que o verdadeiro mesmo com amostras de Date VELHO (cache ou proxy), se uma for honesta', () => {
    // Uma resposta servida de um cache traz o Date de quando foi gravada (até 10 min atrás): sozinha, ela daria MAIS tempo do que há.
    // A MENOR estimativa da janela a neutraliza enquanto houver uma amostra honesta (com o "maior" isto quebraria).
    const aleatorio = mulberry32(SEMENTE + 1);
    const violacoes: Violacao[] = [];
    for (let cenario = 0; cenario < CENARIOS; cenario++) {
      const inicio = 1_700_000_000_000 + Math.floor(aleatorio() * 1e9);
      const duracao = 600_000 + aleatorio() * 10_000_000;
      const prazo = inicio + duracao;
      const quantas = 2 + Math.floor(aleatorio() * 4);
      const honesta = Math.floor(aleatorio() * quantas);
      const envios = Array.from(
        { length: quantas },
        () => inicio + aleatorio() * duracao * 0.9,
      ).sort((a, b) => a - b);
      let agoraVerdadeiro = inicio;
      const local: RelogioLocal = { mono: () => agoraVerdadeiro, parede: () => agoraVerdadeiro };
      const relogio = criarRelogioDoServidor({ relogio: local });
      const registros = envios.map((envio, indice) => {
        const ida = aleatorio() * 2000;
        const volta = aleatorio() * 2000;
        const velhice = indice === honesta ? 0 : aleatorio() * 600_000; // as outras trazem um Date de até 10 min atrás
        return {
          envio,
          ida,
          volta,
          chegada: envio + ida + volta,
          data: Math.floor((envio + ida - velhice) / 1000) * 1000,
        };
      });
      registros.sort((a, b) => a.chegada - b.chegada);
      for (const r of registros)
        relogio.registrar(criarAmostra(r.envio, r.envio, r.chegada, gmt(r.data)));
      const ultima = Math.max(...registros.map((r) => r.chegada));
      agoraVerdadeiro = ultima + aleatorio() * Math.max(1, prazo - ultima);
      if (relogio.amostras().length < quantas) continue; // a honesta saiu da janela de 5 (não acontece com até 5 amostras)

      const verdadeiro = prazo - agoraVerdadeiro;
      const estimado = relogio.restanteMinimoMs(prazo) as number;
      if (estimado > verdadeiro + 1) {
        violacoes.push({
          semente: SEMENTE + 1,
          cenario,
          regra: 'a: Date velho deu mais tempo',
          detalhe: { estimado, verdadeiro },
        });
      }
    }

    expect(violacoes.slice(0, 3)).toEqual([]);
  });

  it('deve mostrar a regra de ouro por força bruta: cada sabotagem do modelo seria pega (sanidade do próprio teste)', () => {
    // Um relógio que usasse o instante de RECEBIMENTO daria MAIS tempo que o verdadeiro; aqui se confere que o cálculo do módulo
    // fica sempre abaixo dele no mesmo cenário determinístico (latência de ida de 2,5 s).
    const r = relogioDeTeste(0, 1_700_000_000_000);
    const envio = r.estado.parede;
    const chegada = envio + 3000; // RTT de 3 s; o servidor carimbou aos 2,5 s
    const carimbo = envio + 2500;
    const prazo = envio + 600_000;
    const a = criarAmostra(0, envio, 3000, gmt(Math.floor(carimbo / 1000) * 1000)) as Amostra;
    r.estado.mono = 3000;
    r.estado.parede = chegada;
    const verdadeiro = prazo - chegada;

    const certo = restanteMinimoDaAmostra(prazo, a, r.local);
    const comRecebimento = prazo - (a.dataDoServidorMs + 1000) - (r.estado.mono - a.recebidoMono);
    const semMargem = prazo - a.dataDoServidorMs - (r.estado.mono - a.enviadoMono);

    expect(certo).toBeLessThanOrEqual(verdadeiro);
    expect(comRecebimento).toBeGreaterThan(certo); // o erro de usar o recebimento é MOSTRAR mais tempo
    expect(semMargem).toBeGreaterThan(certo); // o de esquecer o +1000 também
  });
});
