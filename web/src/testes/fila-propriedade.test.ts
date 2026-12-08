import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroDaApi, type CodigoErro } from '../api/erro';
import { criarArmazenamentoDaFilaEmMemoria } from '../fila/armazenamentoDaFila';
import { criarFilaPersistente, type FilaPersistente } from '../fila/filaPersistente';
import type { TemposDaFila } from '../fila/persistenciaDaFila';

// PROPRIEDADE da fila persistida (fatia 5a): sequências aleatórias de escolher, rede cai e volta, 5xx, recarregar, trocar de conta e
// marcar, contra um servidor simulado que entrega os PUT em ORDEM EMBARALHADA. Gerador próprio e SEMEADO (mulberry32), sem biblioteca.
// O disco é o armazenamento em memória (o mesmo contrato do IndexedDB, já provado em armazenamento-da-fila.test.ts).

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

const SEMENTE = 20261211;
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

interface Violacao {
  semente: number;
  cenario: number;
  regra: string;
  detalhe: Record<string, unknown>;
}

interface Chegada {
  sessao: Conta;
  questaoId: string;
  alternativa: string | null;
  resolver: (valor: unknown) => void;
  recusar: (erro: unknown) => void;
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

const tique = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe(`propriedade da fila persistida (semente ${SEMENTE}, ${CENARIOS} cenários)`, () => {
  it('deve a última escolha vencer, nada sair com a conta errada, nada em voo duas vezes, marcas sem resposta e recarregar sem perder', async () => {
    const aleatorio = mulberry32(SEMENTE);
    const sorteia = <T>(itens: readonly T[]): T =>
      itens[Math.floor(aleatorio() * itens.length)] as T;
    const violacoes: Violacao[] = [];
    let recarregamentos = 0;
    let trocas = 0;
    let puts = 0;

    for (let cenario = 0; cenario < CENARIOS; cenario++) {
      const disco = criarArmazenamentoDaFilaEmMemoria();
      const servidor = {
        salvo: new Map<string, string | null>(),
        online: true,
        cincoXX: false,
        chegadas: [] as Chegada[],
      };
      const sessao = { atual: CONTAS[0] as Conta };
      const escolhidas = new Map<string, Letra>(); // conta:questao -> a ÚLTIMA escolha
      const marcadas = new Set<string>(); // conta:questao
      const registrar = (regra: string, detalhe: Record<string, unknown>) =>
        violacoes.push({ semente: SEMENTE, cenario, regra, detalhe });

      interface Pagina {
        conta: Conta;
        fila: FilaPersistente;
        emVoo: Map<string, number>;
      }

      async function abrirPagina(conta: Conta): Promise<Pagina> {
        const emVoo = new Map<string, number>();
        const fila = criarFilaPersistente({
          contaId: conta,
          tentativaId: tentativaDe(conta),
          contaAtual: () => sessao.atual,
          enviar: (questaoId, alternativa) => {
            puts++;
            const sessaoNoEnvio = sessao.atual;
            // (2) nenhum PUT sai com a sessão de OUTRA conta
            if (sessaoNoEnvio !== conta)
              registrar('2: PUT com a sessão de outra conta', { conta, sessaoNoEnvio, questaoId });
            // (3) nada em voo duas vezes em paralelo para a mesma questão desta página
            const voo = (emVoo.get(questaoId) ?? 0) + 1;
            emVoo.set(questaoId, voo);
            if (voo > 1)
              registrar('3: dois PUT em paralelo na mesma questão', { conta, questaoId });
            return new Promise((resolver, recusar) => {
              servidor.chegadas.push({
                sessao: sessaoNoEnvio,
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
          agora: () => AGORA,
          tempos: TEMPOS,
        });
        await fila.carregarDoDisco();
        const respostas = [...servidor.salvo]
          .filter(([chave]) => chave.startsWith(`${conta}:`))
          .map(([chave, alternativa]) => ({
            questaoId: chave.slice(conta.length + 1),
            alternativa,
          }));
        fila.restaurar(respostas); // como o GET: só preenche o que não tem escolha local
        fila.retomar();
        await tique();
        return { conta, fila, emVoo };
      }

      /** O servidor entrega UM pedido da fila de chegada, em ordem embaralhada. */
      function entregar(indice: number) {
        const [chegada] = servidor.chegadas.splice(indice, 1);
        if (chegada === undefined) return;
        if (!servidor.online) chegada.recusar(new TypeError('fetch failed'));
        else if (servidor.cincoXX)
          chegada.recusar(new ErroDaApi(503, 'RECURSO_OCUPADO' as CodigoErro, {}));
        else {
          servidor.salvo.set(`${chegada.sessao}:${chegada.questaoId}`, chegada.alternativa);
          chegada.resolver({
            questaoId: chegada.questaoId,
            alternativa: chegada.alternativa,
            tempoGastoMs: null,
          });
        }
      }
      /** A página morre (recarregar ou trocar de conta): o que ela deixou em voo chega ou se perde ANTES de a próxima começar (o navegador cancela). */
      const liquidarEmVoo = () => {
        for (const chegada of servidor.chegadas.splice(0)) {
          if (aleatorio() < 0.5 && servidor.online && !servidor.cincoXX) {
            servidor.salvo.set(`${chegada.sessao}:${chegada.questaoId}`, chegada.alternativa);
          }
        }
      };
      const entregarTudo = () => {
        while (servidor.chegadas.length > 0)
          entregar(Math.floor(aleatorio() * servidor.chegadas.length));
      };

      let pagina = await abrirPagina(sessao.atual);
      const eventos = 8 + Math.floor(aleatorio() * 24);
      for (let n = 0; n < eventos; n++) {
        const sorteio = aleatorio();
        if (sorteio < 0.4) {
          const questao = sorteia(QUESTOES);
          const letra = sorteia(LETRAS);
          pagina.fila.registrar(questao, letra);
          escolhidas.set(`${pagina.conta}:${questao}`, letra);
          await tique();
        } else if (sorteio < 0.48) {
          servidor.online = false;
        } else if (sorteio < 0.56) {
          servidor.online = true;
          pagina.fila.tentarAgora();
          await tique();
        } else if (sorteio < 0.61) {
          servidor.cincoXX = !servidor.cincoXX;
        } else if (sorteio < 0.69) {
          // RECARREGAR: a memória se perde, o disco fica. O que o navegador deixou em voo chega ou se perde ANTES da nova página.
          recarregamentos++;
          const antes = new Map(
            QUESTOES.filter((q) => pagina.fila.estadoDe(q).estado !== 'vazia').map((q) => [
              q,
              pagina.fila.estadoDe(q),
            ]),
          );
          const pendentesAntes = pagina.fila
            .pendentes()
            .map((q) => [q, pagina.fila.estadoDe(q).escolha] as const);
          pagina.fila.gravarJa();
          await tique();
          pagina.fila.descarregar();
          liquidarEmVoo();
          pagina = await abrirPagina(pagina.conta);
          // (6) recarregar nunca perde um pendente: a escolha voltou, ou o servidor já a tem
          for (const [questao, escolha] of pendentesAntes) {
            const voltou = pagina.fila.estadoDe(questao).escolha === escolha;
            const noServidor = servidor.salvo.get(`${pagina.conta}:${questao}`) === escolha;
            if (!voltou && !noServidor) {
              registrar('6: recarregar perdeu um pendente', {
                conta: pagina.conta,
                questao,
                escolha,
              });
            }
          }
          void antes;
        } else if (sorteio < 0.75) {
          // TROCAR DE CONTA: só esvazia a memória e muda a conta atual (apagar do disco é da 5c)
          trocas++;
          pagina.fila.gravarJa();
          await tique();
          pagina.fila.descarregar();
          liquidarEmVoo();
          sessao.atual = pagina.conta === CONTAS[0] ? CONTAS[1] : CONTAS[0];
          pagina = await abrirPagina(sessao.atual);
        } else if (sorteio < 0.82) {
          const questao = sorteia(QUESTOES);
          marcadas.add(`${pagina.conta}:${questao}`);
          pagina.fila.gravarMarcas(QUESTOES.filter((q) => marcadas.has(`${pagina.conta}:${q}`)));
          await tique();
        } else {
          if (servidor.chegadas.length > 0)
            entregar(Math.floor(aleatorio() * servidor.chegadas.length));
          await tique();
        }
      }

      // FIM: a rede volta e tudo se acalma (só a página da conta atual está viva).
      servidor.online = true;
      servidor.cincoXX = false;
      for (let rodada = 0; rodada < 12; rodada++) {
        pagina.fila.tentarAgora();
        entregarTudo();
        await tique(20_000);
        entregarTudo();
        await tique();
        if (servidor.chegadas.length === 0 && pagina.fila.pendentes().length === 0) break;
      }

      for (const conta of CONTAS) {
        const pendentesNoDisco = (await disco.carregar(conta, tentativaDe(conta), AGORA)).pendentes;
        const pendentePorQuestao = new Map(
          pendentesNoDisco.map((r) => [r.questaoId, r.alternativa]),
        );
        for (const [chave, ultima] of escolhidas) {
          if (!chave.startsWith(`${conta}:`)) continue;
          const questao = chave.slice(conta.length + 1);
          const salvo = servidor.salvo.get(chave);
          const noDisco = pendentePorQuestao.get(questao);
          // (1) a última escolha vence: o servidor a tem, ou ela está pendente no disco (a conta não é a atual)
          const servidorTem = salvo !== undefined && salvo === ultima;
          const discoTem = pendentePorQuestao.has(questao) && noDisco === ultima;
          if (!servidorTem && !discoTem) {
            registrar('1: a última escolha não venceu', { chave, ultima, salvo, noDisco });
          }
          // a conta atual está acalmada: não pode sobrar pendente dela
          if (conta === pagina.conta && !servidorTem) {
            registrar('1: sobrou pendente na conta atual depois de acalmar', {
              chave,
              ultima,
              salvo,
            });
          }
        }
        // (5) marcas NUNCA criam resposta: tudo que está pendente no disco foi ESCOLHIDO por esta conta
        for (const questao of pendentePorQuestao.keys()) {
          if (!escolhidas.has(`${conta}:${questao}`)) {
            registrar('5: pendente sem escolha (uma marca criou resposta?)', { conta, questao });
          }
        }
      }
      // (5) e o servidor só viu questões que foram ESCOLHIDAS
      for (const chave of servidor.salvo.keys()) {
        if (!escolhidas.has(chave))
          registrar('5: o servidor recebeu uma questão que ninguém escolheu', { chave });
      }
    }

    process.stdout.write(
      `    [propriedade 5a] semente ${SEMENTE}: ${CENARIOS} cenários, ${puts} PUT, ${recarregamentos} recarregamentos, ${trocas} trocas de conta\n`,
    );
    expect(violacoes.slice(0, 3)).toEqual([]); // se falhar, a semente e o cenário vão no diff
    expect(recarregamentos).toBeGreaterThan(CENARIOS / 4); // a propriedade tem de exercitar o recarregar de verdade
    expect(trocas).toBeGreaterThan(CENARIOS / 6);
  }, 120_000);
});
