import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroDaApi, type CodigoErro } from '../api/erro';
import { criarArmazenamentoDaFilaEmMemoria } from '../fila/armazenamentoDaFila';
import {
  criarFilaPersistente,
  INTERVALO_MINIMO_DA_RODADA_MS,
  type FilaPersistente,
} from '../fila/filaPersistente';
import { gravarTodosOsLotes } from '../fila/lotesEmAberto';
import type { TemposDaFila } from '../fila/persistenciaDaFila';
import { sairDaConta } from '../fila/sairDaConta';

// PROPRIEDADE da fila offline COMPLETA (fatia 5c), estendendo a da 5a: além de escolher, rede, 5xx, recarregar, trocar de conta e
// marcar, agora `online`/`offline`/`visível`, encerrar, sair da tela final, logout (com e sem confirmar), perda de sessão e outra
// conta que entra. Gerador próprio e SEMEADO (mulberry32), sem biblioteca. O disco é o armazenamento em memória (o mesmo contrato do
// IndexedDB, provado em armazenamento-da-fila.test.ts e fila-final.test.ts).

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

const SEMENTE = 20261213;
const CENARIOS = 2000;
const CONTAS = ['conta-a', 'conta-b'] as const;
const QUESTOES = ['q1', 'q2', 'q3', 'q4'] as const;
const LETRAS = ['A', 'B', 'C', 'D', 'E', null] as const;
const AGORA = 1_000_000;
const PRAZO = AGORA + 3_600_000;
const TEMPOS: TemposDaFila = { atrasoDoLoteMs: 0, limiteDaGravacaoMs: 1000 };

type Conta = (typeof CONTAS)[number];
type Letra = (typeof LETRAS)[number];
const tentativaDe = (conta: Conta) => `tentativa-${conta}`;
const chaveDe = (conta: Conta, questao: string) => `${conta}:${questao}`;

interface Violacao {
  semente: number;
  cenario: number;
  regra: string;
  detalhe: Record<string, unknown>;
}

interface Chegada {
  sessao: string | null;
  conta: Conta;
  questaoId: string;
  alternativa: string | null;
  resolver: (valor: unknown) => void;
  recusar: (erro: unknown) => void;
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

const tique = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe(`propriedade da fila offline completa (semente ${SEMENTE}, ${CENARIOS} cenários)`, () => {
  it('deve respeitar as invariantes da 5a e, além delas, a limpeza de outras contas, da tela final, a perda de sessão, o logout e o intervalo das rodadas', async () => {
    const aleatorio = mulberry32(SEMENTE);
    const sorteia = <T>(itens: readonly T[]): T =>
      itens[Math.floor(aleatorio() * itens.length)] as T;
    const violacoes: Violacao[] = [];
    const contagens = {
      recarregar: 0,
      encerrar: 0,
      saidas: 0,
      logouts: 0,
      perguntas: 0,
      perdas: 0,
      entradas: 0,
      rodadas: 0,
    };

    for (let cenario = 0; cenario < CENARIOS; cenario++) {
      const disco = criarArmazenamentoDaFilaEmMemoria();
      const relogio = { t: AGORA };
      const servidor = {
        salvo: new Map<string, string | null>(),
        online: true,
        cincoXX: false,
        chegadas: [] as Chegada[],
        encerrada: new Set<Conta>(),
      };
      const sessao: { atual: Conta | null } = { atual: CONTAS[0] };
      const escolhidas = new Map<string, Letra>();
      const apagadas = new Set<Conta>(); // contas cujo disco foi apagado de propósito (logout confirmado ou outra conta entrou)
      const registrar = (regra: string, detalhe: Record<string, unknown>) =>
        violacoes.push({ semente: SEMENTE, cenario, regra, detalhe });

      interface Pagina {
        conta: Conta;
        fila: FilaPersistente;
        emVoo: Map<string, number>;
        /** Os instantes (relógio da simulação) em que uma rodada por evento de fato aconteceu. */
        rodadas: number[];
      }
      let pagina: Pagina | null = null;

      const snapshot = async () => {
        const partes: unknown[] = [];
        for (const conta of CONTAS) {
          const carga = await disco.carregar(conta, tentativaDe(conta), AGORA);
          partes.push([
            conta,
            carga.pendentes.map((r) => [r.questaoId, r.alternativa, r.sequencia]).sort(),
            carga.naoContadas.map((r) => r.questaoId).sort(),
            [...carga.marcas].sort(),
          ]);
        }
        return JSON.stringify(partes);
      };
      const discoDaConta = async (conta: Conta) => {
        const carga = await disco.carregar(conta, tentativaDe(conta), AGORA);
        return carga.pendentes.length + carga.naoContadas.length + carga.marcas.length;
      };

      async function abrirPagina(conta: Conta): Promise<Pagina> {
        const emVoo = new Map<string, number>();
        const fila = criarFilaPersistente({
          contaId: conta,
          tentativaId: tentativaDe(conta),
          contaAtual: () => sessao.atual,
          enviar: (questaoId, alternativa) => {
            const sessaoNoEnvio = sessao.atual;
            // (v) nenhum PUT sai com a sessão de OUTRA conta (nem sem sessão)
            if (sessaoNoEnvio !== conta)
              registrar('v: PUT com a sessão errada', { conta, sessaoNoEnvio, questaoId });
            const voo = (emVoo.get(questaoId) ?? 0) + 1;
            emVoo.set(questaoId, voo);
            if (voo > 1)
              registrar('3: dois PUT em paralelo na mesma questão', { conta, questaoId });
            return new Promise((resolver, recusar) => {
              servidor.chegadas.push({
                sessao: sessaoNoEnvio,
                conta,
                questaoId,
                alternativa,
                resolver: (v) => {
                  emVoo.set(questaoId, (emVoo.get(questaoId) ?? 1) - 1);
                  resolver(v);
                },
                recusar: (e) => {
                  emVoo.set(questaoId, (emVoo.get(questaoId) ?? 1) - 1);
                  recusar(e);
                },
              });
            });
          },
          armazenamento: disco,
          prazoEm: () => PRAZO,
          agora: () => relogio.t,
          tempos: TEMPOS,
        });
        await fila.carregarDoDisco();
        const ordem = [...QUESTOES];
        if (servidor.encerrada.has(conta)) {
          // o GET mostra a tentativa ENCERRADA: o que veio do disco é descartado e nada é reenviado (só o que veio do disco)
          if (fila.encerramento() === null) await fila.descartarEncerrada(ordem);
        }
        const respostas = [...servidor.salvo]
          .filter(([chave]) => chave.startsWith(`${conta}:`))
          .map(([chave, alternativa]) => ({
            questaoId: chave.slice(conta.length + 1),
            alternativa,
          }));
        fila.restaurar(respostas);
        if (servidor.encerrada.has(conta)) fila.encerrar('EXPIRADA');
        else fila.retomar();
        await tique();
        return { conta, fila, emVoo, rodadas: [] };
      }

      function entregar(indice: number) {
        const [chegada] = servidor.chegadas.splice(indice, 1);
        if (chegada === undefined) return;
        if (!servidor.online) chegada.recusar(new TypeError('fetch failed'));
        else if (servidor.cincoXX)
          chegada.recusar(new ErroDaApi(503, 'RECURSO_OCUPADO' as CodigoErro, {}));
        else if (servidor.encerrada.has(chegada.conta)) {
          chegada.recusar(
            new ErroDaApi(409, 'TENTATIVA_ENCERRADA' as CodigoErro, {
              detalhes: { motivo: 'EXPIRADA' },
            }),
          );
        } else {
          servidor.salvo.set(chaveDe(chegada.conta, chegada.questaoId), chegada.alternativa);
          chegada.resolver({
            questaoId: chegada.questaoId,
            alternativa: chegada.alternativa,
            tempoGastoMs: null,
          });
        }
      }
      const entregarTudo = () => {
        while (servidor.chegadas.length > 0)
          entregar(Math.floor(aleatorio() * servidor.chegadas.length));
      };
      /** A página morre (recarregar, trocar de conta, perda de sessão): o que ficou em voo chega ou se perde ANTES da próxima. */
      const liquidarEmVoo = () => {
        for (const chegada of servidor.chegadas.splice(0)) {
          if (
            aleatorio() < 0.5 &&
            servidor.online &&
            !servidor.cincoXX &&
            !servidor.encerrada.has(chegada.conta)
          ) {
            servidor.salvo.set(chaveDe(chegada.conta, chegada.questaoId), chegada.alternativa);
          }
        }
      };
      const rodar = (p: Pagina) => {
        if (p.fila.rodadaPorEvento()) {
          contagens.rodadas++;
          const anterior = p.rodadas.at(-1);
          // (vi) as rodadas por evento respeitam o intervalo mínimo
          if (anterior !== undefined && relogio.t - anterior < INTERVALO_MINIMO_DA_RODADA_MS) {
            registrar('vi: rodadas por evento com menos de 1 s entre elas', {
              anterior,
              agora: relogio.t,
            });
          }
          p.rodadas.push(relogio.t);
        }
      };
      /** A página sai de cena como o hook faz: grava o lote e esvazia a memória (o disco fica). */
      const sairDeCena = async (p: Pagina) => {
        await p.fila.gravarJa();
        p.fila.descarregar();
      };

      pagina = await abrirPagina(CONTAS[0]);
      const eventos = 10 + Math.floor(aleatorio() * 30);
      for (let n = 0; n < eventos; n++) {
        const s = aleatorio();
        const p = pagina;
        if (s < 0.22) {
          // ESCOLHER (a tela fica travada depois de encerrar)
          if (p !== null && p.fila.encerramento() === null) {
            const questao = sorteia(QUESTOES);
            const letra = sorteia(LETRAS);
            p.fila.registrar(questao, letra);
            escolhidas.set(chaveDe(p.conta, questao), letra);
          }
          await tique();
        } else if (s < 0.27) {
          servidor.online = false; // REDE CAI
        } else if (s < 0.33) {
          servidor.online = true; // REDE VOLTA (sem evento: o navegador pode não avisar)
          p?.fila.tentarAgora();
          await tique();
        } else if (s < 0.4) {
          // ONLINE
          if (p !== null) {
            p.fila.informarRede(true);
            rodar(p);
          }
          await tique();
        } else if (s < 0.43) {
          p?.fila.informarRede(false); // OFFLINE: só informa
          await tique();
        } else if (s < 0.49) {
          if (p !== null) rodar(p); // VISÍVEL
          await tique();
        } else if (s < 0.52) {
          servidor.cincoXX = !servidor.cincoXX;
        } else if (s < 0.58) {
          // RECARREGAR (ou abrir a prova de novo): a memória se perde, o disco fica
          contagens.recarregar++;
          const sessaoViva = sessao.atual;
          if (sessaoViva !== null) {
            const pendentesAntes =
              p === null
                ? []
                : p.fila.pendentes().map((q) => [q, p.fila.estadoDe(q).escolha] as const);
            if (p !== null) await sairDeCena(p);
            liquidarEmVoo();
            pagina = await abrirPagina(sessaoViva);
            // (6) recarregar nunca perde um pendente (se a tentativa não encerrou)
            for (const [questao, escolha] of pendentesAntes) {
              if (servidor.encerrada.has(sessaoViva)) continue;
              const voltou = pagina.fila.estadoDe(questao).escolha === escolha;
              const noServidor = servidor.salvo.get(chaveDe(sessaoViva, questao)) === escolha;
              if (!voltou && !noServidor)
                registrar('6: recarregar perdeu um pendente', {
                  conta: sessaoViva,
                  questao,
                  escolha,
                });
            }
          }
        } else if (s < 0.62) {
          // ENCERRAR (409, GET, 0:00 ou botão): o servidor encerra e a fila encerra
          if (p !== null && !servidor.encerrada.has(p.conta)) {
            contagens.encerrar++;
            servidor.encerrada.add(p.conta);
            p.fila.encerrar('EXPIRADA');
            await tique();
          }
        } else if (s < 0.68) {
          // SAIR DA TELA FINAL: só a dona apaga a fila e as marcas da tentativa
          if (p !== null && p.fila.encerramento() !== null) {
            contagens.saidas++;
            const conta = p.conta;
            await p.fila.limparAoSairDaTelaFinal();
            p.fila.descarregar();
            pagina = null;
            // (ii) depois de encerrar e sair da tela final não há registro daquela tentativa
            if ((await discoDaConta(conta)) !== 0)
              registrar('ii: sobrou registro depois de sair da tela final', { conta });
          }
        } else if (s < 0.76) {
          // LOGOUT (com e sem confirmar)
          const conta = sessao.atual;
          if (conta !== null) {
            contagens.logouts++;
            if (p !== null) await p.fila.gravarJa();
            const confirmou = aleatorio() < 0.5;
            const antes = await snapshot();
            let saiu = false;
            const resultado = await sairDaConta({
              contarPendentes: async () => {
                await gravarTodosOsLotes();
                return disco.contarPendentesDaConta(conta);
              },
              apagarFila: () => disco.apagarDaConta(conta),
              sair: () => {
                saiu = true;
                sessao.atual = null;
                p?.fila.descarregar();
                pagina = null;
                return Promise.resolve();
              },
              confirmou,
            });
            if (resultado.tipo === 'perguntar') {
              contagens.perguntas++;
              // (iv) logout com pendentes e SEM confirmação nunca apaga e nunca desloga
              if (confirmou || saiu || sessao.atual !== conta || (await snapshot()) !== antes) {
                registrar('iv: logout com pendentes apagou ou deslogou sem confirmação', {
                  conta,
                  confirmou,
                });
              }
            } else {
              apagadas.add(conta);
              if ((await discoDaConta(conta)) !== 0)
                registrar('iv: o logout não apagou a conta inteira', { conta });
            }
          }
        } else if (s < 0.8) {
          // PERDA DE SESSÃO (expiração): NUNCA apaga
          if (sessao.atual !== null) {
            contagens.perdas++;
            if (p !== null) await p.fila.gravarJa();
            const antes = await snapshot();
            if (p !== null) p.fila.descarregar();
            pagina = null;
            sessao.atual = null;
            await tique();
            if ((await snapshot()) !== antes)
              registrar('iii: a perda de sessão mexeu no disco', {});
          }
        } else if (s < 0.88) {
          // ENTRAR (outra conta, ou a mesma que volta): apaga a fila das OUTRAS contas antes de qualquer leitura
          const nova = sorteia(CONTAS);
          contagens.entradas++;
          if (p !== null) await sairDeCena(p);
          liquidarEmVoo();
          pagina = null;
          sessao.atual = nova;
          await disco.apagarDeOutrasContas(nova);
          for (const outra of CONTAS) {
            if (outra === nova) continue;
            apagadas.add(outra);
            // (i) depois que outra conta entra não existe registro de outra conta no disco
            if ((await discoDaConta(outra)) !== 0)
              registrar('i: sobrou registro de outra conta depois de entrar', { nova, outra });
          }
          pagina = await abrirPagina(nova);
        } else if (s < 0.92) {
          if (p !== null && p.fila.encerramento() === null) {
            const questao = sorteia(QUESTOES);
            p.fila.gravarMarcas([questao]);
          }
          await tique();
        } else if (s < 0.97) {
          if (servidor.chegadas.length > 0)
            entregar(Math.floor(aleatorio() * servidor.chegadas.length));
          await tique();
        } else {
          const passo = Math.floor(aleatorio() * 3000);
          relogio.t += passo;
          await tique(passo);
        }
        relogio.t += Math.floor(aleatorio() * 400);
      }

      // FIM: a rede volta e tudo se acalma (só a página da conta atual está viva)
      servidor.online = true;
      servidor.cincoXX = false;
      for (let rodada = 0; rodada < 12 && pagina !== null; rodada++) {
        pagina.fila.tentarAgora();
        entregarTudo();
        await tique(20_000);
        entregarTudo();
        await tique();
        if (servidor.chegadas.length === 0 && pagina.fila.pendentes().length === 0) break;
      }
      entregarTudo();

      for (const conta of CONTAS) {
        const carga = await disco.carregar(conta, tentativaDe(conta), AGORA);
        const pendentePorQuestao = new Map(
          carga.pendentes.map((r) => [r.questaoId, r.alternativa]),
        );
        const encerrada = servidor.encerrada.has(conta);
        for (const [chave, ultima] of escolhidas) {
          if (!chave.startsWith(`${conta}:`)) continue;
          // (1) a última escolha vence (fora de tentativa encerrada e de disco apagado de propósito)
          if (encerrada || apagadas.has(conta)) continue;
          const questao = chave.slice(conta.length + 1);
          const salvo = servidor.salvo.get(chave);
          const servidorTem = salvo !== undefined && salvo === ultima;
          const discoTem =
            pendentePorQuestao.has(questao) && pendentePorQuestao.get(questao) === ultima;
          if (!servidorTem && !discoTem)
            registrar('1: a última escolha não venceu', { chave, ultima, salvo });
        }
        // (5) marcas nunca criam resposta: todo pendente do disco foi ESCOLHIDO por esta conta
        for (const questao of pendentePorQuestao.keys()) {
          if (!escolhidas.has(chaveDe(conta, questao)))
            registrar('5: pendente sem escolha', { conta, questao });
        }
      }
    }

    process.stdout.write(
      `    [propriedade 5c] semente ${SEMENTE}: ${CENARIOS} cenários; ${JSON.stringify(contagens)}\n`,
    );
    expect(violacoes.slice(0, 3)).toEqual([]); // se falhar, a semente e o cenário vão no diff
    // a propriedade tem de exercitar cada caminho de verdade
    expect(contagens.entradas).toBeGreaterThan(CENARIOS / 4);
    expect(contagens.saidas).toBeGreaterThan(CENARIOS / 20);
    expect(contagens.perguntas).toBeGreaterThan(CENARIOS / 20);
    expect(contagens.perdas).toBeGreaterThan(CENARIOS / 20);
    expect(contagens.rodadas).toBeGreaterThan(CENARIOS / 2);
  }, 240_000);
});
