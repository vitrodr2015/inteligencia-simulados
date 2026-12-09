// @vitest-environment node
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { ErroDaApi } from '../src/api/erro';
import { baseUrlConfigurada, buscarTermosVigentes, criarCliente } from '../src/api/cliente';
import { criarArmazenamentoDaFila } from '../src/fila/armazenamentoDaFila';
import { buscarTentativa, iniciarTentativa } from '../src/provas/api';
import { paraTela } from '../src/questao/paraTela';
import { buscarResultado } from '../src/resultado/api';
import { estadoDaLinha, filtrar, juntar } from '../src/resultado/paraResultado';
import { resultadoDaBusca } from '../src/resultado/resultadoDaBusca';
import { abrirBanco, criarArmazenamento } from '../src/sessao/armazenamento';
import { criarBloqueio } from '../src/sessao/bloqueio';
import { criarCanal } from '../src/sessao/canal';
import { criarGerente } from '../src/sessao/gerente';
import { analisar } from '../src/texto/conversor';
import { enviarFinalizar, enviarResposta } from '../src/tentativa/envio';
import { EXPLICACOES_DA_SEMENTE, GABARITO_DA_SEMENTE } from '../e2e/seed';
import { obterSementeCompartilhada } from './semente-da-rodada';

// Fatia 6a: o resultado com gabarito e explicação contra a API REAL, com os módulos REAIS do app (cliente, `buscarResultado`,
// `paraResultado`, `resultadoDaBusca`, junção e filtro), sem navegador. Dados FICTÍCIOS.

const BASE = baseUrlConfigurada();
const aleatorio = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));
const nota = (texto: string) => process.stdout.write(`    [real] ${texto}\n`);

const bancos: string[] = [];
function novaAba(nomeDoBanco: string) {
  bancos.push(nomeDoBanco);
  const api = criarCliente(BASE);
  const banco = abrirBanco(nomeDoBanco);
  const gerente = criarGerente({
    api,
    armazenamento: criarArmazenamento(nomeDoBanco, banco),
    armazenamentoDaFila: criarArmazenamentoDaFila(banco),
    bloqueio: criarBloqueio(undefined),
    canal: criarCanal(`canal-real-6a-${nomeDoBanco}`),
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

const ordenadas = (t: { questoes: { ordem: number; questaoId: string }[] }) =>
  [...t.questoes].sort((a, b) => a.ordem - b.ordem);

async function falha(promessa: Promise<unknown>): Promise<ErroDaApi> {
  try {
    await promessa;
  } catch (erro) {
    if (erro instanceof ErroDaApi) return erro;
    throw erro;
  }
  throw new Error('era para falhar');
}

describe('API real: o resultado com gabarito e explicação (fatia 6a)', () => {
  it('R1 a R4 e R7. finalizada, expirada, antes de encerrar, outro aluno, ADMIN e o que fica no disco', async () => {
    const semente = await obterSementeCompartilhada(BASE);
    // Registra o que a API devolveu e o que o app enviou (tudo em texto) para os conferir no R7.
    const respostasDoResultado: { corpo: string; cacheControl: string | null }[] = [];
    const corposEnviados: string[] = [];
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const requisicao = entrada instanceof Request ? entrada : null;
      if (requisicao && requisicao.method !== 'GET') {
        corposEnviados.push(await requisicao.clone().text());
      }
      const resposta = await fetchOriginal(entrada, init);
      if (requisicao?.method === 'GET' && /\/tentativas\/[^/]+\/resultado$/.test(requisicao.url)) {
        respostasDoResultado.push({
          corpo: await resposta.clone().text(),
          cacheControl: resposta.headers.get('Cache-Control'),
        });
      }
      return resposta;
    };
    try {
      // A tentativa CURTA (1 minuto) começa já: o R2 espera o prazo enquanto os outros roteiros rodam.
      const abaCurta = novaAba('banco-6a-curta');
      await cadastrarEEntrar(abaCurta);
      const tCurta = await iniciarTentativa(abaCurta.api, semente.provaCurtaId);
      const prazoCurta = Date.parse(tCurta.prazoEm);
      const questoesCurta = ordenadas(tCurta);
      await enviarResposta(abaCurta.api, tCurta.id, questoesCurta[0]!.questaoId, 'B'); // a certa da semente
      await enviarResposta(abaCurta.api, tCurta.id, questoesCurta[1]!.questaoId, 'A'); // a errada (a certa é C)

      // ---------------------------------------------------------------- R1: FINALIZADA, com gabarito conhecido da semente
      const aba1 = novaAba('banco-6a-1');
      await cadastrarEEntrar(aba1);
      const t1 = await iniciarTentativa(aba1.api, semente.provaId);
      const q1 = ordenadas(t1);
      const marcadas: (string | null)[] = ['B', 'A', null, 'D', 'B']; // certa, errada, em branco, certa, errada
      for (const [i, marcada] of marcadas.entries()) {
        if (marcada !== null) await enviarResposta(aba1.api, t1.id, q1[i]!.questaoId, marcada);
      }
      const finalizada = (await enviarFinalizar(aba1.api, t1.id)) as { status?: string };
      expect(finalizada.status).toBe('FINALIZADA');
      const tentativaEncerrada = await buscarTentativa(aba1.api, t1.id);
      expect(tentativaEncerrada.status).toBe('FINALIZADA');

      const resultado = await buscarResultado(aba1.api, t1.id);
      expect(resultadoDaBusca(resultado).tipo).toBe('carregado');
      expect([
        resultado.nota,
        resultado.total,
        resultado.acertos,
        resultado.erros,
        resultado.emBranco,
      ]).toEqual([2, 5, 2, 2, 1]);
      const { linhas, divergente } = juntar(ordenadas(tentativaEncerrada).map(paraTela), resultado);
      expect(divergente).toBe(false);
      expect(linhas).toHaveLength(5);
      for (const [i, linha] of linhas.entries()) {
        // gabarito, marcada e estado batem com o gabarito CONHECIDO da semente
        const item = linha.item;
        expect(item && !('indisponivel' in item)).toBe(true);
        if (!item || 'indisponivel' in item) continue;
        expect(item.gabarito).toBe(GABARITO_DA_SEMENTE[i]);
        expect(item.marcada).toBe(marcadas[i]);
        expect(item.explicacao).toBe(EXPLICACOES_DA_SEMENTE[i]);
        expect(linha.questao.enunciado).toBe(q1[i]!.enunciado); // o enunciado vem do GET da tentativa, ligado pelo questaoId
      }
      expect(linhas.map((l) => estadoDaLinha(l))).toEqual([
        'certa',
        'errada',
        'emBranco',
        'certa',
        'errada',
      ]);
      expect(filtrar(linhas, 'erradas')).toEqual([1, 2, 4]);
      // a explicação com as seis marcas passa pelo conversor: <b> e <br> viram nós, sem sobra de HTML
      const nos = analisar(EXPLICACOES_DA_SEMENTE[0] as string);
      expect(nos.map((no) => no.tipo)).toEqual(['texto', 'b', 'texto', 'br', 'texto']);
      nota(
        'R1: tentativa FINALIZADA (certa, errada, em branco, certa, errada): nota 2 de 5, acertos 2, erros 2, em branco 1; gabarito, marcada, estado e explicação de cada item batem com o gabarito CONHECIDO da semente; junção pelo questaoId com o enunciado do GET; filtro "só as que errei ou deixei em branco" = questões 2, 3 e 5; a explicação com <b> e <br> (aceita pelo validador do backend) vira 5 nós no conversor',
      );

      // ---------------------------------------------------------------- R3: antes de encerrar, 409 e nada da prova
      const abaAndamento = novaAba('banco-6a-andamento');
      await cadastrarEEntrar(abaAndamento);
      const tAndamento = await iniciarTentativa(abaAndamento.api, semente.provaId);
      const emAndamento = await buscarTentativa(abaAndamento.api, tAndamento.id);
      expect(emAndamento.status).toBe('EM_ANDAMENTO'); // o app olha isto PRIMEIRO e não chama o /resultado
      const erro409 = await falha(buscarResultado(abaAndamento.api, tAndamento.id));
      expect(erro409.status).toBe(409);
      expect(erro409.codigo).toBe('TENTATIVA_EM_ANDAMENTO');
      expect(resultadoDaBusca(erro409).tipo).toBe('emAndamento');
      const corpo409 = respostasDoResultado[respostasDoResultado.length - 1]!.corpo;
      expect(corpo409).not.toMatch(/gabarito|explicacao|enunciado|questoes|itens|alternativa/i);
      nota(
        'R3: com a tentativa EM_ANDAMENTO o GET da tentativa diz EM_ANDAMENTO (o app não chama o resultado); o resultado chamado por teste responde 409 TENTATIVA_EM_ANDAMENTO, mapeado para "emAndamento", e o corpo não tem gabarito, explicação, enunciado, questões nem itens',
      );

      // ---------------------------------------------------------------- R4: outro aluno e ADMIN
      const abaOutro = novaAba('banco-6a-outro');
      await cadastrarEEntrar(abaOutro);
      const erroOutro = await falha(buscarResultado(abaOutro.api, t1.id));
      expect(erroOutro.status).toBe(404);
      expect(erroOutro.codigo).toBe('TENTATIVA_NAO_ENCONTRADA');
      expect(resultadoDaBusca(erroOutro).tipo).toBe('naoEncontrado');
      const erroOutroGet = await falha(buscarTentativa(abaOutro.api, t1.id));
      expect(resultadoDaBusca(erroOutroGet).tipo).toBe('naoEncontrado');
      const abaAdmin = novaAba('banco-6a-admin');
      await abaAdmin.gerente.entrar(
        process.env.ADMIN_EMAIL as string,
        process.env.ADMIN_SENHA as string,
      );
      const erroAdmin = await falha(buscarResultado(abaAdmin.api, t1.id));
      expect(erroAdmin.status).toBe(403);
      expect(resultadoDaBusca(erroAdmin).tipo).toBe('semPermissao');
      nota(
        'R4: outro aluno pedindo o resultado da tentativa de A: 404 TENTATIVA_NAO_ENCONTRADA (nunca 403 nem o resultado; o GET da tentativa também 404); ADMIN: 403, mapeado para "semPermissao"',
      );

      // ---------------------------------------------------------------- R2: EXPIRADA (prova curta de 1 minuto)
      // Logo DEPOIS do prazo, ainda DENTRO da tolerância de envio (D210): continua 409, e não grava nada.
      await dormir(Math.max(0, prazoCurta - Date.now()) + 500);
      const aindaNaTolerancia = await falha(buscarResultado(abaCurta.api, tCurta.id));
      expect(aindaNaTolerancia.status).toBe(409);
      expect(aindaNaTolerancia.codigo).toBe('TENTATIVA_EM_ANDAMENTO');
      // Passada a tolerância (3 s), a vencida é expirada pelo próprio pedido (D209).
      await dormir(Math.max(0, prazoCurta - Date.now()) + 6000);
      const expirada = await buscarResultado(abaCurta.api, tCurta.id);
      const tCurtaDepois = await buscarTentativa(abaCurta.api, tCurta.id);
      expect(tCurtaDepois.status).toBe('EXPIRADA');
      expect([expirada.total, expirada.acertos, expirada.erros, expirada.emBranco]).toEqual([
        3, 1, 1, 1,
      ]);
      const juntaCurta = juntar(ordenadas(tCurtaDepois).map(paraTela), expirada);
      expect(juntaCurta.linhas.map((l) => estadoDaLinha(l))).toEqual([
        'certa',
        'errada',
        'emBranco',
      ]);
      const emBrancoCurta = juntaCurta.linhas[2]!.item;
      expect(emBrancoCurta && 'marcada' in emBrancoCurta ? emBrancoCurta.marcada : 'x').toBeNull();
      nota(
        'R2: tentativa EXPIRADA (1 minuto, 2 respostas): 0,5 s depois do prazo (dentro da tolerância) ainda 409 TENTATIVA_EM_ANDAMENTO (D210); 6 s depois o resultado vem com total 3, acertos 1, erros 1, em branco 1; a em branco tem alternativaMarcada nula e estado "em branco"',
      );

      // ---------------------------------------------------------------- R7: cabeçalhos, corpos e disco
      for (const resposta of respostasDoResultado.filter((r) => r.cacheControl !== null)) {
        expect(resposta.cacheControl).toMatch(/no-store/);
      }
      const com200 = respostasDoResultado.filter((r) => r.corpo.includes('"itens"'));
      expect(com200.length).toBe(2); // o da finalizada e o da expirada
      expect(respostasDoResultado.every((r) => r.cacheControl?.includes('no-store'))).toBe(true);
      expect(respostasDoResultado.map((r) => r.corpo).join('')).not.toContain('tempoGastoMs');
      expect(corposEnviados.join('')).not.toContain('tempoGastoMs'); // nenhum PUT nem POST do app levou o campo
      expect(corposEnviados.length).toBeGreaterThan(5);
      // nada do resultado foi parar no disco do app (IndexedDB): gabarito, explicação e itens
      let achouAlgo = false;
      for (const nome of bancos) {
        const banco = await openDB(nome);
        for (const loja of Array.from(banco.objectStoreNames)) {
          const conteudo = JSON.stringify(await banco.getAll(loja));
          if (
            /gabarito|explicacao|Somar 2 e 3|Três vezes quatro|alternativaMarcada/.test(conteudo)
          ) {
            achouAlgo = true;
          }
        }
        banco.close();
      }
      expect(achouAlgo).toBe(false);
      nota(
        `R7: o resultado vem com Cache-Control: no-store (${respostasDoResultado.length} respostas conferidas); nenhum corpo do resultado nem nenhum PUT/POST do app (${corposEnviados.length} corpos) tem tempoGastoMs; nenhum dos ${bancos.length} bancos IndexedDB do app guarda gabarito, explicação nem item de resultado`,
      );
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  }, 150_000); // o R2 espera o prazo de 1 minuto da prova curta
});
