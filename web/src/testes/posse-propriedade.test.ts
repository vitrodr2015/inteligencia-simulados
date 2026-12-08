import { describe, expect, it } from 'vitest';
import { criarPosseDaProva, nomeDoLockDaProva, type PosseDaProva } from '../sessao/posseDaProva';
import { criarLocksFalsos } from './ajudas';

// PROPRIEDADE da posse da prova (fatia 5b): sequências aleatórias de abrir aba, fechar aba, finalizar (soltar o lock com a aba aberta),
// trocar de conta e StrictMode (soltar e pedir de novo), sobre um gerenciador de locks falso fiel. Gerador próprio e SEMEADO
// (mulberry32), sem biblioteca.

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

const SEMENTE = 20261212;
const CENARIOS = 1000;
const CONTAS = ['conta-a', 'conta-b', 'conta-c'] as const;
const TENTATIVAS = ['t1', 't2'] as const;

interface Aba {
  readonly id: number;
  conta: string;
  tentativa: string;
  posse: PosseDaProva;
  /** Tem lock ou pedido na fila (não soltou, não é a aba que "finalizou"). */
  disputando: boolean;
}

interface Violacao {
  semente: number;
  cenario: number;
  regra: string;
  detalhe: Record<string, unknown>;
}

/** Deixa as promessas dos locks falsos andarem (só microtarefas: o gerenciador falso não usa temporizador). */
async function girar() {
  for (let n = 0; n < 40; n++) await Promise.resolve();
}

describe(`propriedade da posse da prova (semente ${SEMENTE}, ${CENARIOS} cenários)`, () => {
  it('deve ter no máximo UMA dona por lock, passar a posse em ordem, não deixar lock nem pedido preso e nunca bloquear contas diferentes', async () => {
    const aleatorio = mulberry32(SEMENTE);
    const sorteia = <T>(itens: readonly T[]): T =>
      itens[Math.floor(aleatorio() * itens.length)] as T;
    const violacoes: Violacao[] = [];
    let esperaramEAssumiram = 0;
    let passos = 0;

    for (let cenario = 0; cenario < CENARIOS; cenario++) {
      const locks = criarLocksFalsos();
      const abas: Aba[] = [];
      /** A ordem de chegada de quem disputa cada lock (o modelo: o primeiro da lista deve ser a dona). */
      const ordem = new Map<string, number[]>();
      let proxima = 0;
      const registrar = (regra: string, detalhe: Record<string, unknown>) =>
        violacoes.push({ semente: SEMENTE, cenario, regra, detalhe });

      const nomeDe = (aba: Aba) => nomeDoLockDaProva(aba.conta, aba.tentativa);
      const entrar = (aba: Aba) => {
        aba.disputando = true;
        const fila = ordem.get(nomeDe(aba)) ?? [];
        fila.push(aba.id);
        ordem.set(nomeDe(aba), fila);
      };
      const sair = (aba: Aba, nome: string) => {
        aba.disputando = false;
        const fila = ordem.get(nome) ?? [];
        ordem.set(
          nome,
          fila.filter((id) => id !== aba.id),
        );
      };
      const abrir = () => {
        const conta = sorteia(CONTAS);
        const tentativa = sorteia(TENTATIVAS);
        const aba: Aba = {
          id: proxima++,
          conta,
          tentativa,
          posse: criarPosseDaProva(locks, conta, tentativa),
          disputando: false,
        };
        abas.push(aba);
        aba.posse.adquirir();
        entrar(aba);
      };

      async function conferir(depoisDe: string) {
        await girar();
        passos++;
        const nomes = new Set([...ordem.keys(), ...locks.donos(), ...locks.naFila()]);
        for (const nome of nomes) {
          const doNome = abas.filter((a) => nomeDe(a) === nome && a.disputando);
          const donas = doNome.filter((a) => a.posse.estado() === 'dona');
          // (a) no máximo UMA dona por lock, e o lock do gerenciador bate com ela
          if (donas.length > 1)
            registrar('a: mais de uma dona', { nome, depoisDe, donas: donas.map((a) => a.id) });
          const concedido = locks.donos().includes(nome);
          if ((donas.length === 1) !== concedido) {
            registrar('a: o lock concedido não bate com a dona', {
              nome,
              depoisDe,
              donas: donas.length,
              concedido,
            });
          }
          // (b) a vez passa em ORDEM de chegada: a primeira da fila é a dona; as outras esperam
          const esperada = (ordem.get(nome) ?? [])[0];
          if (doNome.length > 0) {
            const dona = donas[0];
            if (dona === undefined || dona.id !== esperada) {
              registrar('b: a posse não passou para a primeira da fila', {
                nome,
                depoisDe,
                esperada,
                dona: dona?.id,
                estados: doNome.map((a) => [a.id, a.posse.estado()]),
              });
            }
            for (const outra of doNome.filter((a) => a.id !== esperada)) {
              if (outra.posse.estado() !== 'outra') {
                registrar('b: quem não é a primeira deveria esperar', {
                  nome,
                  depoisDe,
                  aba: outra.id,
                  estado: outra.posse.estado(),
                });
              }
            }
          }
          // (c) NENHUM pedido esquecido na fila: os pedidos pendentes são exatamente os das abas que esperam (quem saiu cancelou o seu)
          const pedidosNaFila = locks.naFila().filter((n) => n === nome).length;
          const abasEsperando = doNome.filter((a) => a.posse.estado() === 'outra').length;
          if (pedidosNaFila !== abasEsperando) {
            registrar('c: pedido esquecido na fila (ou aba esperando sem pedido)', {
              nome,
              depoisDe,
              pedidosNaFila,
              abasEsperando,
            });
          }
          // (d) quem está sozinha no seu lock (conta ou tentativa diferente) nunca espera
          if (doNome.length === 1 && doNome[0]?.posse.estado() !== 'dona') {
            registrar('d: aba sozinha no lock não é dona', { nome, depoisDe });
          }
        }
      }

      const eventos = 6 + Math.floor(aleatorio() * 26);
      for (let n = 0; n < eventos; n++) {
        const sorteio = aleatorio();
        const viva = abas.filter((a) => a.posse.estado() !== 'liberada' || a.disputando);
        const algumaAba = abas.length > 0 ? sorteia(abas) : undefined;
        if (sorteio < 0.3 || algumaAba === undefined) {
          abrir();
          await conferir('abrir');
        } else if (sorteio < 0.55) {
          // FECHAR a aba (desmontar): solta o lock e cancela o pedido da fila
          const nome = nomeDe(algumaAba);
          const eraDona = algumaAba.posse.estado() === 'dona';
          algumaAba.posse.liberar();
          sair(algumaAba, nome);
          abas.splice(abas.indexOf(algumaAba), 1);
          await conferir('fechar');
          if (eraDona && (ordem.get(nome) ?? []).length > 0) esperaramEAssumiram++;
        } else if (sorteio < 0.68) {
          // FINALIZAR: a tela final solta o lock com a aba ainda aberta
          const nome = nomeDe(algumaAba);
          algumaAba.posse.liberar();
          sair(algumaAba, nome);
          await conferir('finalizar');
        } else if (sorteio < 0.82) {
          // TROCAR DE CONTA: solta o lock antigo e pede o novo
          const antigo = nomeDe(algumaAba);
          algumaAba.posse.liberar();
          sair(algumaAba, antigo);
          algumaAba.conta = sorteia(CONTAS);
          algumaAba.posse = criarPosseDaProva(locks, algumaAba.conta, algumaAba.tentativa);
          algumaAba.posse.adquirir();
          entrar(algumaAba);
          await conferir('trocar de conta');
        } else if (sorteio < 0.94 && viva.length > 0) {
          // STRICTMODE: montar, desmontar e montar de novo (soltar e pedir logo em seguida); perde a vez e vai para o fim da fila
          const nome = nomeDe(algumaAba);
          if (algumaAba.disputando) {
            algumaAba.posse.liberar();
            sair(algumaAba, nome);
            algumaAba.posse.adquirir();
            entrar(algumaAba);
            await conferir('strictmode');
          }
        } else {
          await conferir('nada');
        }
      }

      // (c) depois de fechar todas as abas não sobra lock nem pedido na fila
      for (const aba of abas.splice(0)) {
        aba.posse.liberar();
        sair(aba, nomeDe(aba));
      }
      await girar();
      if (locks.donos().length > 0 || locks.naFila().length > 0) {
        registrar('c: sobrou lock ou pedido depois de fechar todas as abas', {
          donos: locks.donos(),
          naFila: locks.naFila(),
        });
      }
    }

    process.stdout.write(
      `    [propriedade 5b] semente ${SEMENTE}: ${CENARIOS} cenários, ${passos} conferências, ${esperaramEAssumiram} passagens de posse ao fechar a dona\n`,
    );
    expect(violacoes.slice(0, 3)).toEqual([]); // se falhar, a semente e o cenário vão no diff
    expect(esperaramEAssumiram).toBeGreaterThan(CENARIOS / 4); // a propriedade tem de exercitar a passagem de posse de verdade
  }, 120_000);
});
