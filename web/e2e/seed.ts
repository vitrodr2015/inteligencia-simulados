// SEMENTE MÍNIMA FICTÍCIA, criada pela própria API (nunca por SQL). Serve à verificação contra a API real (`npm run api:real`)
// e será reaproveitada e ampliada pelas próximas fatias e pela fatia 8 (Playwright).
//
// REGRA DE CONTEÚDO (D249): o repositório é PÚBLICO. Tudo aqui é inventado e original, perguntas triviais de aritmética sem
// relação com nenhuma prova real. NUNCA colar aqui texto de prova, de questão ou de gabarito reais.
//
// As credenciais do administrador vêm SÓ do ambiente (ADMIN_EMAIL e ADMIN_SENHA, as mesmas com que a API subiu num banco
// descartável) e nunca são impressas. Este arquivo roda sozinho, sem o app:
//
//   ADMIN_EMAIL=... ADMIN_SENHA=... VITE_API_BASE_URL=http://localhost:8099 node e2e/seed.ts
//
// e também é importado por scripts/verificar-api-real.ts. Só importa tipos do app (apagados na execução), então roda no Node.
import createClient from 'openapi-fetch';
import type { components, paths } from '../src/api/schema';

type Alternativa = components['schemas']['AlternativaRequest'];

/** A prova curta do fim do tempo (4c): 1 minuto e 3 questões. */
export const DURACAO_DA_PROVA_CURTA_MINUTOS = 1;
export const QUESTOES_DA_PROVA_CURTA = 3;

export interface Semente {
  readonly materiaId: string;
  readonly subtopicoId: string;
  /** Prova PUBLICADA, com 5 questões de múltipla escolha. */
  readonly provaId: string;
  readonly tituloDaProva: string;
  /** Prova em RASCUNHO: o aluno nunca a vê (D191). */
  readonly rascunhoId: string;
  readonly quantidadeDeQuestoes: number;
  readonly duracaoMinutos: number;
  /** Prova PUBLICADA de 1 minuto e 3 questões, para o fim do tempo (4c). */
  readonly provaCurtaId: string;
  readonly tituloDaProvaCurta: string;
  readonly quantidadeDeQuestoesDaProvaCurta: number;
  /** Prova PUBLICADA GRANDE (50 questões geradas por código, 60 minutos), para testar telas estreitas (fatia 8a). */
  readonly provaGrandeId: string;
  readonly tituloDaProvaGrande: string;
  readonly quantidadeDeQuestoesDaProvaGrande: number;
  readonly duracaoDaProvaGrandeMinutos: number;
}

const LETRAS = ['A', 'B', 'C', 'D', 'E'] as const;

/** Cinco perguntas inventadas (aritmética simples). A resposta certa de cada uma é a letra indicada. */
const QUESTOES: ReadonlyArray<{
  enunciado: string;
  opcoes: readonly [string, string, string, string, string];
  gabarito: (typeof LETRAS)[number];
  /** A explicação (opcional): só as seis marcas do contrato. Duas das cinco questões a têm; as outras não (explicação nula). */
  explicacao?: string;
}> = [
  {
    enunciado: 'Quanto é <b>2 + 3</b>?',
    opcoes: ['4', '5', '6', '7', '8'],
    gabarito: 'B',
    explicacao: 'Somar 2 e 3 dá <b>5</b>.<br>A letra B é a certa.',
  },
  { enunciado: 'Quanto é 10 − 4?', opcoes: ['5', '7', '6', '8', '4'], gabarito: 'C' },
  {
    enunciado: 'Quanto é 3 × 4?',
    opcoes: ['12', '7', '10', '14', '9'],
    gabarito: 'A',
    explicacao: 'Três vezes quatro é doze.',
  },
  { enunciado: 'Quanto é 20 ÷ 5?', opcoes: ['2', '3', '5', '4', '6'], gabarito: 'D' },
  { enunciado: 'Qual destes números é par?', opcoes: ['3', '5', '7', '9', '8'], gabarito: 'E' },
];

/** O gabarito CONHECIDO da semente, na ordem das questões (letras). Serve para calcular o esperado sem usar a rota do resultado. */
export const GABARITO_DA_SEMENTE: readonly string[] = QUESTOES.map((q) => q.gabarito);

/** A explicação CONHECIDA da semente, na ordem das questões (null onde não há). Serve para conferir a explicação do resultado. */
export const EXPLICACOES_DA_SEMENTE: readonly (string | null)[] = QUESTOES.map(
  (q) => q.explicacao ?? null,
);

/** Uma questão da semente: enunciado, as cinco opções (A a E, na ordem), a letra certa e a explicação (opcional). */
type QuestaoDaSemente = (typeof QUESTOES)[number];

/** A PROVA GRANDE (fatia 8a): 50 questões geradas por código, para testar 30 a 50 questões em 360 px. 60 minutos. */
export const QUESTOES_DA_PROVA_GRANDE = 50;
export const DURACAO_DA_PROVA_GRANDE_MINUTOS = 60;

const TEXTO_LONGO =
  'Este é um texto fictício e bem longo, escrito só para testar a rolagem e a quebra de linha em telas estreitas. ';

/**
 * Gera as 50 questões da prova grande: aritmética simples, sem NENHUM conteúdo real (D249). DETERMINÍSTICA (nenhum sorteio: a mesma saída
 * sempre). Variedade: as seis marcas permitidas (`<b> <u> <i> <sup> <sub> <br>`), as entidades `&lt;` e `&amp;`, o gabarito espalhado
 * pelas cinco letras, duas explicações (uma com `<b>` e `<br>`) e um enunciado bem longo.
 */
export function gerarQuestoesDaProvaGrande(): QuestaoDaSemente[] {
  return Array.from({ length: QUESTOES_DA_PROVA_GRANDE }, (_, indice) => {
    const n = indice + 1;
    const gabarito = LETRAS[(n * 7 + 3) % 5] as (typeof LETRAS)[number];
    const posicaoDoCerto = LETRAS.indexOf(gabarito);
    const a = 12 + n;
    const b = (n % 9) + 2;
    let enunciado: string;
    let certo: number;
    let explicacao: string | undefined;
    switch (n % 10) {
      case 0:
        enunciado = `Quanto é ${a} + ${b}?`;
        certo = a + b;
        break;
      case 1:
        enunciado = `Quanto é ${a} − ${b}?`;
        certo = a - b;
        break;
      case 2:
        enunciado = `Quanto é ${a} × ${b}?`;
        certo = a * b;
        break;
      case 3: {
        const quociente = (n % 7) + 2;
        enunciado = `Quanto é ${b * quociente} ÷ ${b}?`;
        certo = quociente;
        if (n === 33) explicacao = 'Dividir é repartir em partes iguais.';
        break;
      }
      case 4:
        enunciado = `Quanto é <b>${a}</b> + <i>${b}</i>?`;
        certo = a + b;
        break;
      case 5:
        enunciado =
          n === 25
            ? `Leia o texto com atenção. ${TEXTO_LONGO.repeat(35)}Depois do texto: qual é o dobro de <u>${a}</u>?`
            : `Qual é o dobro de <u>${a}</u>?`;
        certo = 2 * a;
        break;
      case 6:
        enunciado = `Quanto é ${b}<sup>2</sup>?`;
        certo = b * b;
        break;
      case 7:
        enunciado = `Qual é o valor de ${a}<sub>10</sub> + ${b}?`;
        certo = a + b;
        if (n === 7) explicacao = `<b>Somando</b> ${a} e ${b}.<br>O resultado é ${a + b}.`;
        break;
      case 8:
        enunciado = `Leia com atenção:<br>${a} + ${b}<br>Quanto dá?`;
        certo = a + b;
        break;
      default: {
        enunciado = `É verdade que ${a} &lt; ${a + b + 1} &amp; ${b} &lt; ${a}?`;
        const opcoes = ['Não', 'Só a primeira', 'Só a segunda', 'Nenhuma das anteriores'];
        opcoes.splice(posicaoDoCerto, 0, 'Sim');
        return {
          enunciado,
          opcoes: opcoes as unknown as QuestaoDaSemente['opcoes'],
          gabarito,
        };
      }
    }
    const erradas = [certo + 1, certo - 1, certo + 2, certo + 10].map(String);
    erradas.splice(posicaoDoCerto, 0, String(certo));
    return {
      enunciado,
      opcoes: erradas as unknown as QuestaoDaSemente['opcoes'],
      gabarito,
      ...(explicacao === undefined ? {} : { explicacao }),
    };
  });
}

function exigir(nome: string): string {
  const valor = process.env[nome];
  if (!valor)
    throw new Error(`Defina ${nome} no ambiente (valor do banco descartável, nunca de produção).`);
  return valor;
}

/**
 * Cria a semente pela API: matéria, subtópico, uma prova com 5 questões, uma PROVA CURTA (1 minuto, 3 questões) e uma PROVA GRANDE (50 questões, 60 minutos), todas com gabarito e publicadas, e uma prova em
 * rascunho. Cada execução usa nomes novos e sorteia o ano e o semestre pelo sufixo aleatório: a API recusa (409) duas provas com
 * a mesma banca, ano e semestre, então repetir a semente exige variar isso. Mesmo assim, o mais seguro é UMA semente por banco.
 */
export async function semear(
  baseUrl: string,
  admin: { email: string; senha: string } = {
    email: exigir('ADMIN_EMAIL'),
    senha: exigir('ADMIN_SENHA'),
  },
): Promise<Semente> {
  const sufixo = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  const api = createClient<paths>({ baseUrl });

  const entrada = await api.POST('/api/v1/auth/signin', {
    body: { email: admin.email, senha: admin.senha },
  });
  if (entrada.data === undefined) {
    throw new Error(`O signin do administrador foi recusado (${entrada.response.status}).`);
  }
  const autorizacao = { Authorization: `Bearer ${entrada.data.accessToken}` };
  const cabecalhos = { headers: autorizacao };

  async function dar<T>(
    passo: string,
    chamada: Promise<{ data?: T; response: Response }>,
  ): Promise<T> {
    const { data, response } = await chamada;
    if (data === undefined) throw new Error(`Semente: ${passo} falhou (${response.status}).`);
    return data;
  }

  const materia = await dar(
    'matéria',
    api.POST('/api/v1/materias', {
      ...cabecalhos,
      body: {
        nome: `Matemática fictícia ${sufixo}`,
        descricao: 'Matéria inventada para os testes.',
      },
    }),
  );
  const subtopico = await dar(
    'subtópico',
    api.POST('/api/v1/subtopicos', {
      ...cabecalhos,
      body: { materiaId: materia.id, nome: `Contas simples ${sufixo}` },
    }),
  );

  const numero = Number.parseInt(sufixo, 16);

  /** Cria uma prova com as primeiras `quantas` questões, aplica o gabarito e a publica (tudo pela API). */
  async function criarProvaPublicada(dados: {
    titulo: string;
    banca: string;
    ano: number;
    semestre: number;
    duracaoMinutos: number;
    questoes: readonly QuestaoDaSemente[];
  }) {
    const questoes = dados.questoes;
    const prova = await dar(
      'prova',
      api.POST('/api/v1/admin/provas', {
        ...cabecalhos,
        body: {
          titulo: dados.titulo,
          banca: dados.banca,
          ano: dados.ano,
          semestre: dados.semestre,
          duracaoMinutos: dados.duracaoMinutos,
          quantidadeQuestoes: questoes.length,
        },
      }),
    );
    for (const [indice, questao] of questoes.entries()) {
      const alternativas: Alternativa[] = LETRAS.map((letra, i) => ({
        letra,
        texto: questao.opcoes[i] ?? '',
      }));
      await dar(
        `questão ${indice + 1}`,
        api.POST('/api/v1/admin/provas/{id}/questoes', {
          ...cabecalhos,
          params: { path: { id: prova.id } },
          body: {
            numero: indice + 1,
            subtopicoId: subtopico.id,
            enunciado: questao.enunciado,
            ...(questao.explicacao === undefined ? {} : { explicacao: questao.explicacao }),
            alternativas,
            dificuldade: 'FACIL',
          },
        }),
      );
    }
    await dar(
      'gabarito',
      api.PUT('/api/v1/admin/provas/{id}/gabarito', {
        ...cabecalhos,
        params: { path: { id: prova.id } },
        body: { itens: questoes.map((q, i) => ({ numero: i + 1, gabarito: q.gabarito })) },
      }),
    );
    await dar(
      'publicação',
      api.PATCH('/api/v1/provas/{id}/publish', {
        ...cabecalhos,
        params: { path: { id: prova.id } },
      }),
    );
    return prova;
  }

  const tituloDaProva = `Simulado fictício ${sufixo}`;
  const duracaoMinutos = 30;
  const prova = await criarProvaPublicada({
    titulo: tituloDaProva,
    banca: 'Banca Fictícia',
    ano: 2000 + (numero % 101),
    semestre: 1 + (numero % 2),
    duracaoMinutos,
    questoes: QUESTOES,
  });

  // A PROVA CURTA (1 minuto, 3 questões) serve ao fim do tempo (fatia 4c). Banca, ano e semestre DIFERENTES da principal: a API
  // recusa (409) duas provas com a mesma banca, ano e semestre.
  const tituloDaProvaCurta = `Prova curta fictícia ${sufixo}`;
  const provaCurta = await criarProvaPublicada({
    titulo: tituloDaProvaCurta,
    banca: 'Banca Fictícia Curta',
    ano: 2000 + ((numero + 1) % 101),
    semestre: 1 + ((numero + 1) % 2),
    duracaoMinutos: DURACAO_DA_PROVA_CURTA_MINUTOS,
    questoes: QUESTOES.slice(0, QUESTOES_DA_PROVA_CURTA),
  });

  // A PROVA GRANDE (50 questões, 60 minutos): outra banca, ano e semestre (a API recusa 409 a repetição dos três).
  const tituloDaProvaGrande = `Prova grande fictícia ${sufixo}`;
  const provaGrande = await criarProvaPublicada({
    titulo: tituloDaProvaGrande,
    banca: 'Banca Fictícia Grande',
    ano: 2000 + ((numero + 2) % 101),
    semestre: 1 + ((numero + 2) % 2),
    duracaoMinutos: DURACAO_DA_PROVA_GRANDE_MINUTOS,
    questoes: gerarQuestoesDaProvaGrande(),
  });

  const rascunho = await dar(
    'prova em rascunho',
    api.POST('/api/v1/admin/provas', {
      ...cabecalhos,
      body: {
        titulo: `Rascunho fictício ${sufixo}`,
        duracaoMinutos: 20,
        quantidadeQuestoes: 5,
      },
    }),
  );

  return {
    materiaId: materia.id,
    subtopicoId: subtopico.id,
    provaId: prova.id,
    tituloDaProva,
    rascunhoId: rascunho.id,
    quantidadeDeQuestoes: QUESTOES.length,
    duracaoMinutos,
    provaCurtaId: provaCurta.id,
    tituloDaProvaCurta,
    quantidadeDeQuestoesDaProvaCurta: QUESTOES_DA_PROVA_CURTA,
    provaGrandeId: provaGrande.id,
    tituloDaProvaGrande,
    quantidadeDeQuestoesDaProvaGrande: QUESTOES_DA_PROVA_GRANDE,
    duracaoDaProvaGrandeMinutos: DURACAO_DA_PROVA_GRANDE_MINUTOS,
  };
}

// Execução direta (`node e2e/seed.ts`): imprime só os ids da semente (nunca credenciais nem tokens).
if (
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href
) {
  const base = process.env.VITE_API_BASE_URL;
  if (!base) throw new Error('Defina VITE_API_BASE_URL (por exemplo, http://localhost:8099).');
  const semente = await semear(base);
  process.stdout.write(`${JSON.stringify(semente, null, 2)}\n`);
}
