// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import { criarArmazenamentoDaFila } from '../src/fila/armazenamentoDaFila';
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
const nota = (texto: string) => process.stdout.write(`    [real] ${texto}\n`);

function novaAba(nomeDoBanco: string) {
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
