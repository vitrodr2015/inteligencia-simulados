// @vitest-environment node
// (Ambiente Node de propósito: o Node tem o `navigator.locks` VERDADEIRO (Web Locks) e o jsdom o esconde.)
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import { criarArmazenamentoDaFila } from '../src/fila/armazenamentoDaFila';
import { criarFilaPersistente } from '../src/fila/filaPersistente';
import { TEMPOS_PADRAO } from '../src/fila/persistenciaDaFila';
import { buscarTentativa, iniciarTentativa } from '../src/provas/api';
import { abrirBanco, criarArmazenamento } from '../src/sessao/armazenamento';
import { criarBloqueio, gerenciadorDoNavegador } from '../src/sessao/bloqueio';
import { criarCanal } from '../src/sessao/canal';
import { criarGerente } from '../src/sessao/gerente';
import { criarPosseDaProva, nomeDoLockDaProva } from '../src/sessao/posseDaProva';
import { enviarFinalizar, enviarResposta } from '../src/tentativa/envio';
import type { FilaDeRespostas } from '../src/tentativa/FilaDeRespostas';
import { obterSementeCompartilhada } from './semente-da-rodada';

// Fatia 5b: UMA aba por prova com o Web Locks VERDADEIRO do Node, contra a API real. Cada "aba" é uma posse e uma fila persistente
// sobre o MESMO banco falso. Dados FICTÍCIOS.

const BASE = baseUrlConfigurada();
const aleatorio = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));
const nota = (texto: string) => process.stdout.write(`    [real] ${texto}\n`);

function novaAba(nomeDoBanco: string) {
  const api = criarCliente(BASE);
  const banco = abrirBanco(nomeDoBanco);
  const armazenamentoDaFila = criarArmazenamentoDaFila(banco);
  const gerente = criarGerente({
    api,
    armazenamento: criarArmazenamento(nomeDoBanco, banco),
    armazenamentoDaFila,
    bloqueio: criarBloqueio(undefined),
    canal: criarCanal(`canal-real-5b-${nomeDoBanco}`),
  });
  api.use(gerente.middleware);
  return { api, gerente, armazenamentoDaFila, nomeDoBanco };
}

async function novoAluno(aba: ReturnType<typeof novaAba>) {
  const email = `aluno.${aleatorio(6)}@exemplo.invalid`;
  const senha = `Aa1-${aleatorio(12)}`;
  const termos = await buscarTermosVigentes(aba.api);
  await aba.gerente.cadastrar({
    nome: 'Aluno Ficticio da Verificacao',
    email,
    dataNascimento: '2008-05-10',
    senha,
    aceiteTermosVersao: termos.versao,
  });
  const usuario = await aba.gerente.entrar(email, senha);
  return { email, usuario };
}

/** Uma "página" da prova: a fila persistente real, com a rede que o roteiro corta e religa. */
function abrirPagina(
  aba: ReturnType<typeof novaAba>,
  contaId: string,
  tentativaId: string,
  prazoMs: number,
  rede: { cortada: boolean; puts: number },
  armazenamento = aba.armazenamentoDaFila,
) {
  return criarFilaPersistente({
    contaId,
    tentativaId,
    contaAtual: aba.gerente.contaAtual,
    enviar: (questaoId, alternativa) => {
      rede.puts += 1;
      if (rede.cortada) return Promise.reject(new TypeError('fetch failed'));
      return enviarResposta(aba.api, tentativaId, questaoId, alternativa);
    },
    armazenamento,
    prazoEm: () => prazoMs,
    agora: Date.now,
    tempos: TEMPOS_PADRAO,
  });
}

function aguardarSalva(fila: FilaDeRespostas, questaoId: string) {
  return new Promise<void>((resolver, rejeitar) => {
    const limite = setTimeout(() => {
      parar();
      rejeitar(
        new Error(`a questão não chegou a "salva" (está em "${fila.estadoDe(questaoId).estado}")`),
      );
    }, 8000);
    const parar = fila.ouvir(() => {
      if (fila.estadoDe(questaoId).estado === 'salva') {
        clearTimeout(limite);
        parar();
        resolver();
      }
    });
    if (fila.estadoDe(questaoId).estado === 'salva') {
      clearTimeout(limite);
      parar();
      resolver();
    }
  });
}

async function esperarEstado(posse: ReturnType<typeof criarPosseDaProva>, estado: string) {
  for (let n = 0; n < 200 && posse.estado() !== estado; n++) await dormir(10);
  expect(posse.estado()).toBe(estado);
}

describe('API real: uma aba por prova com os Web Locks verdadeiros do Node (fatia 5b)', () => {
  it('R1 a R4. dona e segunda aba, assumir, tela final, contas diferentes e conteúdo do banco', async () => {
    const locks = gerenciadorDoNavegador();
    expect(locks, 'o Node precisa ter navigator.locks (Web Locks)').toBeDefined();
    const semente = await obterSementeCompartilhada(BASE);
    const corposDePut: string[] = [];
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
      if (entrada instanceof Request && entrada.method === 'PUT')
        corposDePut.push(await entrada.clone().text());
      return fetchOriginal(entrada, init);
    };
    try {
      // ---------------------------------------------------------------- R1: duas abas na MESMA tentativa
      const aba1 = novaAba('banco-5b-1');
      const aluno1 = await novoAluno(aba1);
      const t1 = await iniciarTentativa(aba1.api, semente.provaId);
      const ids = [...t1.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
      const prazo1 = Date.parse(t1.prazoEm);
      const conta1 = aluno1.usuario.id;

      const posseA = criarPosseDaProva(locks, conta1, t1.id);
      posseA.adquirir();
      await esperarEstado(posseA, 'dona');
      const redeA = { cortada: true, puts: 0 };
      const paginaA = abrirPagina(aba1, conta1, t1.id, prazo1, redeA);
      await paginaA.carregarDoDisco();
      paginaA.registrar(ids[0] as string, 'A');
      paginaA.registrar(ids[0] as string, 'B'); // a última escolha da questão 1
      paginaA.registrar(ids[1] as string, 'C');
      await dormir(300); // lote de 50 ms; a rede cortada recusa o envio
      paginaA.gravarJa();
      await dormir(100);
      expect(redeA.puts).toBeGreaterThan(0); // a dona TENTOU enviar (a rede estava cortada)

      // a SEGUNDA aba: a posse diz "outra"; ela não monta fila, não lê o disco e não envia nada
      const acessosDaB: string[] = [];
      const armazenamentoDaB = {
        carregar: (...args: Parameters<typeof aba1.armazenamentoDaFila.carregar>) => {
          acessosDaB.push('carregar');
          return aba1.armazenamentoDaFila.carregar(...args);
        },
        gravarLote: (...args: Parameters<typeof aba1.armazenamentoDaFila.gravarLote>) => {
          acessosDaB.push('gravarLote');
          return aba1.armazenamentoDaFila.gravarLote(...args);
        },
        descartarTentativa: (
          ...args: Parameters<typeof aba1.armazenamentoDaFila.descartarTentativa>
        ) => {
          acessosDaB.push('descartarTentativa');
          return aba1.armazenamentoDaFila.descartarTentativa(...args);
        },
      };
      const posseB = criarPosseDaProva(locks, conta1, t1.id);
      posseB.adquirir();
      await esperarEstado(posseB, 'outra');
      await dormir(100);
      expect(posseB.estado()).toBe('outra'); // continua esperando enquanto A for dona
      expect(acessosDaB).toEqual([]);
      const locksAgora = await locks?.query();
      expect(locksAgora?.held?.map((l) => l.name)).toEqual([nomeDoLockDaProva(conta1, t1.id)]);
      expect(locksAgora?.pending?.map((l) => l.name)).toEqual([nomeDoLockDaProva(conta1, t1.id)]);

      // a dona libera (a aba fechou): a segunda ASSUME sozinha, lê o disco, faz o GET, retoma e o servidor termina com a última escolha
      paginaA.descarregar();
      posseA.liberar();
      await esperarEstado(posseB, 'dona');
      expect(posseB.assumiu()).toBe(true);
      const redeB = { cortada: false, puts: 0 };
      const paginaB = abrirPagina(aba1, conta1, t1.id, prazo1, redeB, armazenamentoDaB);
      await paginaB.carregarDoDisco(); // o disco SÓ é lido agora que é dona
      expect(acessosDaB).toContain('carregar');
      expect(paginaB.estadoDe(ids[0] as string)).toMatchObject({
        estado: 'pendente',
        escolha: 'B',
      });
      const doServidor = await buscarTentativa(aba1.api, t1.id);
      expect(doServidor.respostas).toHaveLength(0); // a rede da dona estava cortada: o servidor não tinha nada
      paginaB.restaurar(
        doServidor.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
      );
      paginaB.retomar();
      await aguardarSalva(paginaB, ids[0] as string);
      await aguardarSalva(paginaB, ids[1] as string);
      const salvas = await buscarTentativa(aba1.api, t1.id);
      const porQuestao = new Map(salvas.respostas.map((r) => [r.questaoId, r.alternativa]));
      expect(porQuestao.get(ids[0] as string)).toBe('B'); // a ÚLTIMA escolha
      expect(porQuestao.get(ids[1] as string)).toBe('C');
      expect(salvas.respostas).toHaveLength(2);
      nota(
        'R1: a 1ª aba é dona (Web Locks reais do Node) e a 2ª fica "outra" na fila sem ler o disco nem enviar; ao a dona liberar, a 2ª assumiu sozinha, leu o disco, fez o GET e o servidor terminou com a última escolha de cada questão (B e C)',
      );

      // ---------------------------------------------------------------- R2: a tela final solta o lock; a 2ª aba vê a tentativa encerrada
      const posseC = criarPosseDaProva(locks, conta1, t1.id);
      posseC.adquirir();
      await esperarEstado(posseC, 'outra'); // uma 3ª aba espera atrás da B
      const final = await enviarFinalizar(aba1.api, t1.id); // a B (dona) finaliza: 200
      expect((final as { status: string }).status).toBe('FINALIZADA');
      posseB.liberar(); // a TELA FINAL solta o lock
      await esperarEstado(posseC, 'dona');
      const vistaPelaC = await buscarTentativa(aba1.api, t1.id);
      expect(vistaPelaC.status).toBe('FINALIZADA'); // a aba que esperava vê "Esta tentativa já terminou", não fica presa
      paginaB.descarregar();
      posseC.liberar();
      await dormir(50);
      const depois = await locks?.query();
      expect(depois?.held ?? []).toEqual([]);
      expect(depois?.pending ?? []).toEqual([]);
      nota(
        'R2: ao a dona mostrar a tela final e soltar o lock, a aba que esperava assumiu e o GET já mostra FINALIZADA ("Esta tentativa já terminou"); depois de liberar tudo, nenhum lock nem pedido ficou no gerenciador',
      );

      // ---------------------------------------------------------------- R3: duas contas diferentes não se bloqueiam
      const aba2 = novaAba('banco-5b-2');
      const aluno2 = await novoAluno(aba2);
      const t2 = await iniciarTentativa(aba2.api, semente.provaId);
      const posse1 = criarPosseDaProva(locks, conta1, t2.id);
      const posse2 = criarPosseDaProva(locks, aluno2.usuario.id, t2.id);
      posse1.adquirir();
      posse2.adquirir();
      await esperarEstado(posse1, 'dona');
      await esperarEstado(posse2, 'dona');
      expect(nomeDoLockDaProva(conta1, t2.id)).not.toBe(
        nomeDoLockDaProva(aluno2.usuario.id, t2.id),
      );
      posse1.liberar();
      posse2.liberar();
      await dormir(50);
      nota(
        'R3: duas contas diferentes (nomes de lock diferentes) foram donas ao mesmo tempo, sem se bloquear',
      );

      // ---------------------------------------------------------------- R4: corpos e conteúdo do banco
      const cru = await openDB('banco-5b-1');
      const conteudo = JSON.stringify({
        fila: await cru.getAll('fila'),
        marcas: await cru.getAll('marcas'),
        chaves: [...(await cru.getAllKeys('fila')), ...(await cru.getAllKeys('marcas'))],
      });
      cru.close();
      expect(corposDePut.length).toBeGreaterThanOrEqual(2);
      for (const corpo of corposDePut)
        expect(Object.keys(JSON.parse(corpo) as object)).toEqual(['alternativa']);
      expect(corposDePut.join('')).not.toMatch(/tempoGastoMs/i);
      expect(conteudo).not.toMatch(
        /token|bearer|@|senha|nome|gabarito|explicacao|correta|tempoGastoMs/i,
      );
      expect(conteudo).not.toContain(aluno1.email);
      nota(
        `R4: ${corposDePut.length} PUT só com "alternativa" (nenhum tempoGastoMs); os objetos fila e marcas só têm ids públicos, letras, sequência e carimbos`,
      );
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  }, 120_000);
});
