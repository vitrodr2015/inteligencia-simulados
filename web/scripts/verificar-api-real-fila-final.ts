// @vitest-environment node
// (Ambiente Node, como na 5b: Web Locks e BroadcastChannel verdadeiros do Node.)
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import {
  criarArmazenamentoDaFila,
  type ArmazenamentoDaFila,
} from '../src/fila/armazenamentoDaFila';
import { criarFilaPersistente } from '../src/fila/filaPersistente';
import { TEMPOS_PADRAO } from '../src/fila/persistenciaDaFila';
import { sairDaConta } from '../src/fila/sairDaConta';
import { buscarTentativa, iniciarTentativa } from '../src/provas/api';
import { abrirBanco, criarArmazenamento } from '../src/sessao/armazenamento';
import { criarBloqueio } from '../src/sessao/bloqueio';
import { criarCanal } from '../src/sessao/canal';
import { criarGerente } from '../src/sessao/gerente';
import { enviarFinalizar, enviarResposta } from '../src/tentativa/envio';
import type { FilaDeRespostas } from '../src/tentativa/FilaDeRespostas';
import { obterSementeCompartilhada } from './semente-da-rodada';

// Fatia 5c: reenvio por evento, `naoContada` no disco, reabrir encerrada, DUAS CONTAS reais, logout com pergunta e conteúdo dos objetos,
// com os módulos REAIS sobre `fake-indexeddb`, contra a API real. Dados FICTÍCIOS.

const BASE = baseUrlConfigurada();
const aleatorio = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));
const dormirAte = (instante: number) => dormir(Math.max(0, instante - Date.now()));
const nota = (texto: string) => process.stdout.write(`    [real] ${texto}\n`);

function novaAba(
  nomeDoBanco: string,
  armazenamentoDaFila?: (base: ArmazenamentoDaFila) => ArmazenamentoDaFila,
) {
  const api = criarCliente(BASE);
  const banco = abrirBanco(nomeDoBanco);
  const base = criarArmazenamentoDaFila(banco);
  const arm = armazenamentoDaFila ? armazenamentoDaFila(base) : base;
  const gerente = criarGerente({
    api,
    armazenamento: criarArmazenamento(nomeDoBanco, banco),
    armazenamentoDaFila: arm,
    bloqueio: criarBloqueio(undefined),
    canal: criarCanal(`canal-real-5c-${nomeDoBanco}`),
  });
  api.use(gerente.middleware);
  return { api, gerente, armazenamentoDaFila: arm, nomeDoBanco };
}

async function cadastrarEEntrar(aba: ReturnType<typeof novaAba>) {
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
  return { email, senha, usuario };
}

interface Rede {
  cortada: boolean;
  puts: number;
}
function abrirPagina(
  aba: ReturnType<typeof novaAba>,
  contaId: string,
  tentativaId: string,
  prazoMs: number,
  rede: Rede,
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

const ordenadas = (t: { questoes: { ordem: number; questaoId: string }[] }) =>
  [...t.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);

describe('API real: a fila offline completa (fatia 5c)', () => {
  it('R1 a R6. reenvio por evento, fim do tempo, reabrir encerrada, duas contas, logout e conteúdo do banco', async () => {
    const semente = await obterSementeCompartilhada(BASE);
    const corposDePut: string[] = [];
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
      if (entrada instanceof Request && entrada.method === 'PUT')
        corposDePut.push(await entrada.clone().text());
      return fetchOriginal(entrada, init);
    };
    try {
      // ---- prepara o R2/R3 já (a prova curta tem 1 minuto): uma resposta que só existe no disco
      const abaCurta = novaAba('banco-5c-curta');
      const alunoCurta = await cadastrarEEntrar(abaCurta);
      const tCurta = await iniciarTentativa(abaCurta.api, semente.provaCurtaId);
      const idsCurta = ordenadas(tCurta);
      const prazoCurta = Date.parse(tCurta.prazoEm);
      const redeCurta: Rede = { cortada: true, puts: 0 };
      const paginaCurta = abrirPagina(
        abaCurta,
        alunoCurta.usuario.id,
        tCurta.id,
        prazoCurta,
        redeCurta,
      );
      await paginaCurta.carregarDoDisco();
      paginaCurta.retomar();
      paginaCurta.registrar(idsCurta[1] as string, 'B'); // a questão 2 da prova curta
      await dormir(300);

      // ---------------------------------------------------------------- R1: reenvio por `online`, uma rodada, rajada sem laço
      const aba1 = novaAba('banco-5c-1');
      const aluno1 = await cadastrarEEntrar(aba1);
      const t1 = await iniciarTentativa(aba1.api, semente.provaId);
      const ids1 = ordenadas(t1);
      const rede1: Rede = { cortada: true, puts: 0 };
      const pagina1 = abrirPagina(aba1, aluno1.usuario.id, t1.id, Date.parse(t1.prazoEm), rede1);
      await pagina1.carregarDoDisco();
      pagina1.retomar(); // o GET já confirmou que a tentativa segue aberta
      pagina1.registrar(ids1[0] as string, 'A');
      pagina1.registrar(ids1[0] as string, 'B'); // a última escolha da questão 1
      pagina1.registrar(ids1[1] as string, 'C');
      await dormir(300);
      const putsComRedeCortada = rede1.puts;
      rede1.cortada = false; // a rede voltou e o navegador avisou: `online`
      const rodadas = Array.from({ length: 5 }, () => pagina1.rodadaPorEvento());
      expect(rodadas).toEqual([true, false, false, false, false]); // UMA rodada; a rajada não vira laço
      await aguardarSalva(pagina1, ids1[0] as string);
      await aguardarSalva(pagina1, ids1[1] as string);
      const salvas1 = await buscarTentativa(aba1.api, t1.id);
      const porQuestao1 = new Map(salvas1.respostas.map((r) => [r.questaoId, r.alternativa]));
      expect(porQuestao1.get(ids1[0] as string)).toBe('B');
      expect(porQuestao1.get(ids1[1] as string)).toBe('C');
      expect(salvas1.respostas).toHaveLength(2);
      expect(rede1.puts).toBe(putsComRedeCortada + 2); // a rodada mandou exatamente as duas últimas escolhas
      nota(
        'R1: rede cortada, 3 escolhas em 2 questões; o `online` disparou UMA rodada (5 eventos em rajada = 1 rodada) e o servidor recebeu exatamente a última escolha de cada questão (B e C), com 2 PUT na rodada',
      );

      // ---------------------------------------------------------------- R5 (parte 1): logout com pendentes pergunta; "Sair e perder" apaga a conta
      const aba5 = novaAba('banco-5c-5');
      const aluno5 = await cadastrarEEntrar(aba5);
      const tPrincipal = await iniciarTentativa(aba5.api, semente.provaId);
      const rede5: Rede = { cortada: true, puts: 0 };
      const pagina5 = abrirPagina(
        aba5,
        aluno5.usuario.id,
        tPrincipal.id,
        Date.parse(tPrincipal.prazoEm),
        rede5,
      );
      await pagina5.carregarDoDisco();
      pagina5.retomar();
      pagina5.registrar(ordenadas(tPrincipal)[0] as string, 'D');
      pagina5.registrar(ordenadas(tPrincipal)[1] as string, null);
      // (sem esperar os 50 ms do lote: o logout manda gravar todos os lotes antes de contar)
      const saida = (confirmou: boolean) =>
        sairDaConta({
          contarPendentes: () => aba5.gerente.contarPendentesDaConta(),
          apagarFila: () => aba5.gerente.apagarFilaDaConta(),
          sair: () => aba5.gerente.sair(),
          confirmou,
        });
      const pergunta = await saida(false);
      expect(pergunta).toEqual({ tipo: 'perguntar', pendentes: 2 });
      expect(aba5.gerente.temAccess()).toBe(true); // NÃO deslogou
      expect(await aba5.armazenamentoDaFila.contarPendentesDaConta(aluno5.usuario.id)).toBe(2); // NÃO apagou
      const aposVoltar = await saida(false); // "Voltar" e perguntar de novo: continua intacto
      expect(aposVoltar.tipo).toBe('perguntar');
      pagina5.descarregar();
      expect(await saida(true)).toEqual({ tipo: 'saiu' }); // "Sair e perder"
      expect(aba5.gerente.temAccess()).toBe(false);
      expect(await aba5.armazenamentoDaFila.contarPendentesDaConta(aluno5.usuario.id)).toBe(0);
      nota(
        'R5: logout com 2 respostas ainda não enviadas: perguntou (sem deslogar e sem apagar, duas vezes); "Sair e perder" apagou a conta inteira e deslogou; o lote em memória foi gravado antes de contar',
      );

      // ---------------------------------------------------------------- R4: DUAS CONTAS REAIS no mesmo navegador
      const chamadas: string[] = [];
      const abaAB = novaAba('banco-5c-ab', (base) => ({
        ...base,
        carregar: (conta, ...resto) => {
          chamadas.push(`carregar:${conta}`);
          return base.carregar(conta, ...resto);
        },
        apagarDeOutrasContas: (conta) => {
          chamadas.push(`apagarDeOutrasContas:${conta}`);
          return base.apagarDeOutrasContas(conta);
        },
      }));
      const alunoA = await cadastrarEEntrar(abaAB);
      const tA = await iniciarTentativa(abaAB.api, semente.provaId);
      const idsA = ordenadas(tA);
      const redeA: Rede = { cortada: true, puts: 0 };
      const paginaA = abrirPagina(abaAB, alunoA.usuario.id, tA.id, Date.parse(tA.prazoEm), redeA);
      await paginaA.carregarDoDisco();
      paginaA.registrar(idsA[0] as string, 'E');
      paginaA.registrar(idsA[1] as string, 'A');
      await dormir(300);
      paginaA.gravarJa();
      paginaA.descarregar();
      // a sessão de A se PERDE por expiração (outra aba avisou): NÃO apaga
      const canalDeOutraAba = criarCanal('canal-real-5c-banco-5c-ab');
      canalDeOutraAba.emitir({ tipo: 'perdida' });
      await dormir(200);
      canalDeOutraAba.fechar();
      expect(abaAB.gerente.temAccess()).toBe(false);
      expect(await abaAB.armazenamentoDaFila.contarPendentesDaConta(alunoA.usuario.id)).toBe(2);
      chamadas.length = 0;

      // entra a conta B (outro aluno de verdade, outro cadastro): a fila de A é apagada ANTES de qualquer leitura
      const alunoB = await cadastrarEEntrar(abaAB);
      expect(chamadas[0]).toBe(`apagarDeOutrasContas:${alunoB.usuario.id}`);
      expect(chamadas.filter((c) => c.startsWith('carregar'))).toEqual([]);
      expect(await abaAB.armazenamentoDaFila.contarPendentesDaConta(alunoA.usuario.id)).toBe(0);
      const tB = await iniciarTentativa(abaAB.api, semente.provaId);
      const redeB: Rede = { cortada: false, puts: 0 };
      const paginaB = abrirPagina(abaAB, alunoB.usuario.id, tB.id, Date.parse(tB.prazoEm), redeB);
      await paginaB.carregarDoDisco();
      expect(paginaB.temEscolhaLocal()).toBe(false); // nada de A
      paginaB.retomar();
      await dormir(150);
      expect(redeB.puts).toBe(0); // nada enviado com dado de A
      expect(chamadas.indexOf(`apagarDeOutrasContas:${alunoB.usuario.id}`)).toBeLessThan(
        chamadas.findIndex((c) => c.startsWith('carregar')),
      );
      paginaB.descarregar();
      // o mesmo aluno A volta: o servidor nunca recebeu nada da fila dele (a de B nunca usou dado de A)
      await abaAB.gerente.sair();
      await abaAB.gerente.entrar(alunoA.email, alunoA.senha);
      const doServidorA = await buscarTentativa(abaAB.api, tA.id);
      expect(doServidorA.respostas).toHaveLength(0);
      nota(
        'R4: a conta A ficou com 2 pendentes no disco; a perda de sessão NÃO apagou; ao entrar a conta B (cadastro real) a fila de A foi apagada ANTES de qualquer leitura (1ª chamada = apagarDeOutrasContas, nenhum carregar antes), B não leu nem enviou nada de A (0 PUT) e o servidor continua sem respostas na tentativa de A',
      );

      // ---------------------------------------------------------------- R2/R3: o fim do tempo (prova curta de 1 min)
      await dormirAte(prazoCurta + 3500);
      redeCurta.cortada = false; // a rede volta (e o relógio já passou do prazo + tolerância)
      expect(paginaCurta.rodadaPorEvento()).toBe(true); // `visibilitychange` visível: UMA rodada
      for (let n = 0; n < 100 && paginaCurta.encerramento() === null; n++) await dormir(50);
      expect(paginaCurta.encerramento()?.motivo).toBe('EXPIRADA'); // o servidor respondeu 409 TENTATIVA_ENCERRADA (EXPIRADA)
      await dormir(200);
      const doDisco = await abaCurta.armazenamentoDaFila.carregar(
        alunoCurta.usuario.id,
        tCurta.id,
        Date.now(),
      );
      expect(doDisco.pendentes).toEqual([]);
      expect(doDisco.naoContadas.map((r) => r.questaoId)).toEqual([idsCurta[1]]); // `naoContada` NO DISCO
      // recarregar (nova instância sobre o mesmo disco) MANTÉM a lista
      paginaCurta.descarregar();
      const recarregada = abrirPagina(abaCurta, alunoCurta.usuario.id, tCurta.id, prazoCurta, {
        cortada: false,
        puts: 0,
      });
      await recarregada.carregarDoDisco();
      expect(recarregada.carregadasDoDisco()).toBe(0); // nenhuma é `pendente`
      const lida = await buscarTentativa(abaCurta.api, tCurta.id);
      expect(lida.status).toBe('EXPIRADA');
      expect(lida.respostas).toHaveLength(0); // a resposta nunca chegou a tempo
      // R3: reabrir encerrada: o aviso com os números e o disco limpo, sem reenviar nada
      await recarregada.descartarEncerrada(idsCurta);
      expect(recarregada.numerosDescartados()).toEqual([2]); // "questão 2"
      expect(recarregada.descartadasNoCarregamento()).toBe(1);
      expect(
        await abaCurta.armazenamentoDaFila.carregar(alunoCurta.usuario.id, tCurta.id, Date.now()),
      ).toEqual({
        pendentes: [],
        naoContadas: [],
        marcas: [],
      });
      nota(
        'R2: prova curta: a resposta só no disco passou do prazo; a rodada por `visibilitychange` recebeu 409 TENTATIVA_ENCERRADA (EXPIRADA); ela virou `naoContada` NO DISCO e recarregar (nova instância) manteve a lista. R3: reabrir a encerrada: GET = EXPIRADA, mensagem com os números [questão 2], 1 descartada, disco limpo, 0 reenvio',
      );

      // ---------------------------------------------------------------- R2 (final): sair da tela final apaga a tentativa
      const aba6 = novaAba('banco-5c-6');
      const aluno6 = await cadastrarEEntrar(aba6);
      const t6 = await iniciarTentativa(aba6.api, semente.provaId);
      const rede6: Rede = { cortada: true, puts: 0 };
      const pagina6 = abrirPagina(aba6, aluno6.usuario.id, t6.id, Date.parse(t6.prazoEm), rede6);
      await pagina6.carregarDoDisco();
      pagina6.retomar();
      pagina6.registrar(ordenadas(t6)[0] as string, 'C');
      pagina6.gravarMarcas([ordenadas(t6)[1] as string]);
      await dormir(300);
      const finalizado = (await enviarFinalizar(aba6.api, t6.id)) as { status: string };
      expect(finalizado.status).toBe('FINALIZADA');
      pagina6.encerrar('FINALIZADA'); // a tela final aparece: o que não chegou vira `naoContada` no disco
      await dormir(200);
      const naTelaFinal = await aba6.armazenamentoDaFila.carregar(
        aluno6.usuario.id,
        t6.id,
        Date.now(),
      );
      expect(naTelaFinal.naoContadas).toHaveLength(1);
      expect(naTelaFinal.marcas).toHaveLength(1);
      await pagina6.limparAoSairDaTelaFinal(); // o aluno saiu de verdade da tela final
      expect(await aba6.armazenamentoDaFila.carregar(aluno6.usuario.id, t6.id, Date.now())).toEqual(
        {
          pendentes: [],
          naoContadas: [],
          marcas: [],
        },
      );
      nota(
        'R2 (final): na tela final do FINALIZAR (200 FINALIZADA) a resposta não enviada e a marca ficaram no disco; ao sair da tela final tudo da tentativa foi apagado',
      );

      // ---------------------------------------------------------------- R6: corpos e conteúdo dos objetos do banco
      let conteudo = '';
      for (const nome of [
        'banco-5c-1',
        'banco-5c-ab',
        'banco-5c-curta',
        'banco-5c-5',
        'banco-5c-6',
      ]) {
        const cru = await openDB(nome);
        conteudo += JSON.stringify({
          fila: await cru.getAll('fila'),
          marcas: await cru.getAll('marcas'),
          chaves: [...(await cru.getAllKeys('fila')), ...(await cru.getAllKeys('marcas'))],
        });
        cru.close();
      }
      expect(corposDePut.length).toBeGreaterThanOrEqual(3);
      for (const corpo of corposDePut)
        expect(Object.keys(JSON.parse(corpo) as object)).toEqual(['alternativa']);
      expect(corposDePut.join('')).not.toMatch(/tempoGastoMs/i);
      expect(conteudo).not.toMatch(
        /token|bearer|@|senha|nome|gabarito|explicacao|correta|tempoGastoMs/i,
      );
      expect(conteudo).not.toContain(aluno1.email);
      nota(
        `R6: ${corposDePut.length} PUT só com "alternativa" (nenhum tempoGastoMs); os objetos fila e marcas de todos os bancos só têm ids públicos, letras, sequência e carimbos (sem token, e-mail, nome nem gabarito)`,
      );
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  }, 300_000);
});
