// @vitest-environment node
import { QueryClient } from '@tanstack/react-query';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import { criarArmazenamentoDaFila } from '../src/fila/armazenamentoDaFila';
import {
  buscarPaginaDoHistorico,
  chaveDoHistorico,
  prefixoDoHistorico,
} from '../src/historico/api';
import { acaoDoItem, juntarPaginas, notaDoItem } from '../src/historico/paraHistorico';
import { iniciarTentativa } from '../src/provas/api';
import { abrirBanco, criarArmazenamento } from '../src/sessao/armazenamento';
import { criarBloqueio } from '../src/sessao/bloqueio';
import { criarCanal } from '../src/sessao/canal';
import { criarGerente } from '../src/sessao/gerente';
import { enviarFinalizar } from '../src/tentativa/envio';
import { obterSementeCompartilhada } from './semente-da-rodada';

// Fatia 6b, passo 1 (ANTES de qualquer tela): o resumo do GET /tentativas contra a API REAL. Dados FICTÍCIOS.

const BASE = baseUrlConfigurada();
const aleatorio = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));
const bancos: string[] = [];
const nota = (texto: string) => process.stdout.write(`    [real] ${texto}\n`);

function novaAba(nomeDoBanco: string) {
  bancos.push(nomeDoBanco);
  const api = criarCliente(BASE);
  const banco = abrirBanco(nomeDoBanco);
  const gerente = criarGerente({
    api,
    armazenamento: criarArmazenamento(nomeDoBanco, banco),
    armazenamentoDaFila: criarArmazenamentoDaFila(banco),
    bloqueio: criarBloqueio(undefined),
    canal: criarCanal(`canal-real-6b-${nomeDoBanco}`),
  });
  api.use(gerente.middleware);
  return { api, gerente };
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
  return aba.gerente.entrar(email, senha);
}

describe('API real: o resumo do histórico (fatia 6b, passo 1)', () => {
  it('R6 e R5. total sempre, nulos em andamento, 2 páginas, isolamento, ADMIN e no-store', async () => {
    const semente = await obterSementeCompartilhada(BASE);
    const abaA = novaAba('banco-6b-a');
    await cadastrarEEntrar(abaA);

    // 25 tentativas FINALIZADAS (iniciar e finalizar em branco) e uma EM_ANDAMENTO por último = 26 (2 páginas de 20).
    const criadas: string[] = [];
    for (let i = 0; i < 25; i++) {
      const t = await iniciarTentativa(abaA.api, semente.provaId);
      await enviarFinalizar(abaA.api, t.id);
      criadas.push(t.id);
    }
    const andamento = await iniciarTentativa(abaA.api, semente.provaId);
    criadas.push(andamento.id);

    const pedir = async (api: typeof abaA.api, query: Record<string, string>) => {
      const r = await api.GET('/api/v1/tentativas', { params: { query } });
      return {
        dados: r.data,
        status: r.response.status,
        cache: r.response.headers.get('Cache-Control'),
      };
    };

    // R6: total (inteiro) sempre; acertos e nota nulos em andamento.
    const p0 = await pedir(abaA.api, {});
    expect(p0.status).toBe(200);
    const pag0 = p0.dados!;
    expect(pag0.conteudo).toHaveLength(20);
    for (const item of pag0.conteudo) expect(Number.isInteger(item.total)).toBe(true);
    const doAndamento = pag0.conteudo.find((i) => i.id === andamento.id)!;
    expect(doAndamento.status).toBe('EM_ANDAMENTO');
    expect([doAndamento.acertos, doAndamento.nota, doAndamento.finalizadaEm]).toEqual([
      null,
      null,
      null,
    ]);
    expect(doAndamento.total).toBe(semente.quantidadeDeQuestoes);
    const umaFinalizada = pag0.conteudo.find((i) => i.status === 'FINALIZADA')!;
    expect(Number.isInteger(umaFinalizada.acertos)).toBe(true);
    expect(umaFinalizada.finalizadaEm).not.toBeNull();
    expect(umaFinalizada.total).toBe(semente.quantidadeDeQuestoes);
    nota(
      `R6: o resumo traz total inteiro em TODOS os ${pag0.conteudo.length} itens da página 0 (valor ${doAndamento.total}, igual ao da prova da semente); a EM_ANDAMENTO tem acertos, nota e finalizadaEm nulos; a FINALIZADA tem acertos inteiro (${umaFinalizada.acertos}) e finalizadaEm preenchido`,
    );

    // R5: ordem, páginas, totais.
    expect([pag0.pagina, pag0.tamanho, pag0.totalElementos, pag0.totalPaginas]).toEqual([
      0, 20, 26, 2,
    ]);
    const p1 = (await pedir(abaA.api, { page: '1' })).dados!;
    expect([p1.pagina, p1.conteudo.length, p1.totalElementos, p1.totalPaginas]).toEqual([
      1, 6, 26, 2,
    ]);
    const todos = [...pag0.conteudo, ...p1.conteudo];
    expect(todos[0]!.id).toBe(andamento.id); // a mais recente primeiro
    const instantes = todos.map((i) => Date.parse(i.iniciadaEm));
    for (let i = 1; i < instantes.length; i++)
      expect(instantes[i]!).toBeLessThanOrEqual(instantes[i - 1]!);
    expect(new Set(todos.map((i) => i.id)).size).toBe(26); // sem repetição entre páginas
    expect([...todos.map((i) => i.id)].sort()).toEqual([...criadas].sort()); // exatamente as 26 criadas
    const maior = await pedir(abaA.api, { size: '60' });
    expect(maior.dados!.tamanho).toBe(50);
    expect(maior.dados!.conteudo).toHaveLength(26);
    nota(
      `R5: ordem iniciadaEm decrescente (a em andamento, a mais nova, vem primeiro); página 0 com 20 e página 1 com 6; totalElementos 26 e totalPaginas 2 coerentes; as 26 criadas aparecem UMA vez cada nas 2 páginas; size=60 é reduzido a 50 (tamanho aplicado 50)`,
    );

    // Outro aluno, página fora do intervalo, ADMIN, no-store.
    const abaB = novaAba('banco-6b-b');
    await cadastrarEEntrar(abaB);
    const deB = (await pedir(abaB.api, {})).dados!;
    expect([deB.conteudo.length, deB.totalElementos, deB.totalPaginas]).toEqual([0, 0, 0]);
    const foraB = (await pedir(abaB.api, { page: '7' })).dados!;
    expect(foraB.conteudo).toHaveLength(0);
    const foraA = await pedir(abaA.api, { page: '99' });
    expect(foraA.status).toBe(200); // D29: página além do fim = 200 vazio
    expect(foraA.dados!.conteudo).toHaveLength(0);
    expect(foraA.dados!.totalElementos).toBe(26);
    const abaAdmin = novaAba('banco-6b-admin');
    await abaAdmin.gerente.entrar(
      process.env.ADMIN_EMAIL as string,
      process.env.ADMIN_SENHA as string,
    );
    const doAdmin = await pedir(abaAdmin.api, {});
    expect(doAdmin.status).toBe(403);
    expect(p0.cache).toMatch(/no-store/);
    expect(foraA.cache).toMatch(/no-store/);
    nota(
      'R5 (isolamento): o outro aluno vê lista vazia (0 elementos, 0 páginas), também com page=7; a página 99 do aluno A dá 200 com lista vazia e totalElementos 26 (D29); ADMIN recebe 403; Cache-Control: no-store nas respostas conferidas (200 normal e página vazia)',
    );
  }, 120_000);
});

describe('API real: o fluxo completo do histórico com os módulos reais (fatia 6b, passo 2)', () => {
  it('3 tentativas (finalizada, expirada, em andamento): item por status, total, invalidação, isolamento, IndexedDB e tempoGastoMs', async () => {
    const semente = await obterSementeCompartilhada(BASE);
    const corposEnviados: string[] = [];
    const corposRecebidos: string[] = [];
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const requisicao = entrada instanceof Request ? entrada : null;
      if (requisicao && requisicao.method !== 'GET')
        corposEnviados.push(await requisicao.clone().text());
      const resposta = await fetchOriginal(entrada, init);
      if (
        requisicao &&
        /\/api\/v1\/tentativas(\?|$)/.test(requisicao.url) &&
        requisicao.method === 'GET'
      ) {
        corposRecebidos.push(await resposta.clone().text());
      }
      return resposta;
    };
    try {
      const aba = novaAba('banco-6b-fluxo');
      const usuario = await cadastrarEEntrar(aba);
      // a curta começa primeiro (1 minuto): enquanto isso as outras duas são feitas
      const curta = await iniciarTentativa(aba.api, semente.provaCurtaId);
      const prazoCurta = Date.parse(curta.prazoEm);
      const finalizada = await iniciarTentativa(aba.api, semente.provaId);
      await enviarFinalizar(aba.api, finalizada.id);
      const andamento = await iniciarTentativa(aba.api, semente.provaId);

      // o cache do app (React Query) com a chave da conta, como a tela faz
      const consultas = new QueryClient();
      const chave = chaveDoHistorico(usuario.id);
      const buscar = async () =>
        consultas.fetchInfiniteQuery({
          queryKey: chave,
          initialPageParam: 0,
          queryFn: ({ pageParam }) => buscarPaginaDoHistorico(aba.api, pageParam),
          pages: 1,
          getNextPageParam: () => undefined,
        });
      const antes = juntarPaginas((await buscar()).pages).itens;
      const por = (id: string) => antes.find((i) => i.id === id)!;
      expect(antes.map((i) => i.id)).toEqual([andamento.id, finalizada.id, curta.id]); // a mais nova primeiro
      expect(por(andamento.id).status).toBe('EM_ANDAMENTO');
      expect(notaDoItem(por(andamento.id))).toEqual({ tipo: 'nenhuma' });
      expect(acaoDoItem(por(andamento.id))).toBe('retomar');
      expect(por(finalizada.id).status).toBe('FINALIZADA');
      expect(acaoDoItem(por(finalizada.id))).toBe('verResultado');
      expect(notaDoItem(por(finalizada.id))).toEqual({
        tipo: 'nota',
        acertos: 0,
        total: semente.quantidadeDeQuestoes,
      });
      expect(por(curta.id).status).toBe('EM_ANDAMENTO'); // ainda dentro do prazo
      expect(por(andamento.id).tituloDaProva).toBe(semente.tituloDaProva);
      expect(por(curta.id).tituloDaProva).toBe(semente.tituloDaProvaCurta);
      expect(por(curta.id).total).toBe(semente.quantidadeDeQuestoesDaProvaCurta);

      // invalidar ao finalizar: depois do finalizar da curta... (fazemos com a "andamento": finaliza e invalida)
      expect(consultas.getQueryState(chave)?.isInvalidated).toBe(false);
      await enviarFinalizar(aba.api, andamento.id);
      await consultas.invalidateQueries({ queryKey: prefixoDoHistorico, refetchType: 'none' });
      expect(consultas.getQueryState(chave)?.isInvalidated).toBe(true);
      const depois = juntarPaginas((await buscar()).pages).itens;
      expect(depois.find((i) => i.id === andamento.id)?.status).toBe('FINALIZADA');
      expect(acaoDoItem(depois.find((i) => i.id === andamento.id)!)).toBe('verResultado');

      // a curta expira: depois do prazo mais a tolerância (3 s) a lista a mostra EXPIRADA (D219)
      await dormir(Math.max(0, prazoCurta - Date.now()) + 6000);
      const final = juntarPaginas((await buscar()).pages).itens;
      const expirada = final.find((i) => i.id === curta.id)!;
      expect(expirada.status).toBe('EXPIRADA');
      expect(acaoDoItem(expirada)).toBe('verResultado');
      const notaExpirada = notaDoItem(expirada);
      expect(notaExpirada).toEqual({
        tipo: 'nota',
        acertos: 0,
        total: semente.quantidadeDeQuestoesDaProvaCurta,
      });
      expect(final.every((i) => Number.isInteger(i.total))).toBe(true);

      // outro aluno não vê nada deste
      const abaB = novaAba('banco-6b-fluxo-b');
      await cadastrarEEntrar(abaB);
      const deB = await buscarPaginaDoHistorico(abaB.api, 0);
      expect([deB.itens.length, deB.totalElementos]).toEqual([0, 0]);

      // nada do histórico no disco do app, e nenhum tempoGastoMs enviado nem recebido
      let achouAlgo = false;
      for (const nome of bancos) {
        const banco = await openDB(nome);
        for (const loja of Array.from(banco.objectStoreNames)) {
          const conteudo = JSON.stringify(await banco.getAll(loja));
          if (
            new RegExp(
              `${semente.tituloDaProva}|${semente.tituloDaProvaCurta}|tituloDaProva|gabarito|explicacao|acertos`,
            ).test(conteudo)
          )
            achouAlgo = true;
        }
        banco.close();
      }
      expect(achouAlgo).toBe(false);
      expect(corposEnviados.join('')).not.toContain('tempoGastoMs');
      expect(corposRecebidos.join('')).not.toContain('tempoGastoMs');
      expect(corposEnviados.length).toBeGreaterThan(3);
      nota(
        `FLUXO: 3 tentativas (curta, finalizada, em andamento) listadas da mais nova para a mais antiga; EM_ANDAMENTO sem nota e com "retomar"; FINALIZADA com nota "0 de ${semente.quantidadeDeQuestoes}" e "verResultado"; total inteiro em todos (curta ${semente.quantidadeDeQuestoesDaProvaCurta}); título igual ao da semente; invalidar ao finalizar marca a chave da conta e a nova busca traz FINALIZADA; a curta aparece EXPIRADA depois do prazo com nota "0 de ${semente.quantidadeDeQuestoesDaProvaCurta}"; outro aluno vê 0; ${bancos.length} bancos IndexedDB sem título, gabarito, explicação nem acertos; ${corposEnviados.length} corpos enviados e ${corposRecebidos.length} listas recebidas sem tempoGastoMs`,
      );
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  }, 150_000);
});
