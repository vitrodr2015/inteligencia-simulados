import { describe, expect, it } from 'vitest';
import { ErroDaApi } from '../api/erro';
import { formatarInstante } from '../historico/formato';
import {
  acaoDoItem,
  juntarPaginas,
  notaDoItem,
  paraItem,
  paraPagina,
  temProximaPagina,
  type ItemDoHistorico,
} from '../historico/paraHistorico';
import { resultadoDoHistorico } from '../historico/resultadoDoHistorico';
import {
  modeloDaRotaDoHistorico,
  ESTADO_VINDO_DO_HISTORICO,
  rotaDoHistorico,
  rotaDoResultado,
} from '../rotas';

// Unitários do histórico (fatia 6b): view-model por lista branca, mapa de erros, junção das páginas, nota e ação. Dados FICTÍCIOS.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function bruto(n: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: uuid(n),
    provaId: uuid(900),
    tituloDaProva: `Prova fictícia ${n}`,
    status: 'FINALIZADA',
    iniciadaEm: '2026-12-08T12:00:00Z',
    prazoEm: '2026-12-08T13:00:00Z',
    finalizadaEm: '2026-12-08T12:30:00Z',
    acertos: 3,
    nota: 3,
    total: 5,
    ...extra,
  };
}

const pagina = (conteudo: unknown, extra: Record<string, unknown> = {}) => ({
  conteudo,
  pagina: 0,
  tamanho: 20,
  totalElementos: 1,
  totalPaginas: 1,
  ...extra,
});

function erro(status: number, codigo: string | null = null, esperarSegundos: number | null = null) {
  return new ErroDaApi(status, codigo as ErroDaApi['codigo'], { esperarSegundos });
}

describe('paraItem (lista branca)', () => {
  it('deve copiar so os campos conhecidos quando o item e valido', () => {
    const item = paraItem(bruto(1));

    expect(item).toEqual({
      id: uuid(1),
      provaId: uuid(900),
      tituloDaProva: 'Prova fictícia 1',
      status: 'FINALIZADA',
      iniciadaEm: '2026-12-08T12:00:00Z',
      prazoEm: '2026-12-08T13:00:00Z',
      finalizadaEm: '2026-12-08T12:30:00Z',
      acertos: 3,
      nota: 3,
      total: 5,
    });
  });

  it('deve ignorar qualquer campo extra do servidor', () => {
    const item = paraItem(bruto(1, { gabarito: 'A', explicacao: 'x', questoes: [1], senha: 'y' }));

    expect(Object.keys(item as object).sort()).toEqual(
      [
        'acertos',
        'finalizadaEm',
        'id',
        'iniciadaEm',
        'nota',
        'prazoEm',
        'provaId',
        'status',
        'tituloDaProva',
        'total',
      ].sort(),
    );
  });

  it('deve zerar acertos, nota e finalizadaEm quando esta EM_ANDAMENTO, mesmo que o servidor mande valores', () => {
    const item = paraItem(bruto(1, { status: 'EM_ANDAMENTO' }));

    expect([item?.acertos, item?.nota, item?.finalizadaEm]).toEqual([null, null, null]);
  });

  it.each([
    ['total negativo', { total: -1 }],
    ['total decimal', { total: 2.5 }],
    ['total texto', { total: '5' }],
    ['total ausente', { total: undefined }],
    ['total nulo', { total: null }],
    ['status fora da lista', { status: 'CANCELADA' }],
    ['status minusculo', { status: 'finalizada' }],
    ['id que nao e UUID', { id: 'abc' }],
    ['titulo que nao e texto', { tituloDaProva: 7 }],
    ['provaId ausente', { provaId: undefined }],
    ['iniciadaEm que nao e data', { iniciadaEm: 'ontem' }],
    ['prazoEm ausente', { prazoEm: undefined }],
    ['finalizadaEm lixo', { finalizadaEm: 'x' }],
    ['acertos negativo', { acertos: -1 }],
    ['acertos texto', { acertos: 'tres' }],
    ['nota decimal', { nota: 1.5 }],
  ])('deve descartar o item quando %s', (_nome, extra) => {
    expect(paraItem(bruto(1, extra))).toBeNull();
  });

  it.each([null, undefined, 'x', 7, [], [bruto(1)]])(
    'deve descartar o que nao e objeto (%j)',
    (entrada) => {
      expect(paraItem(entrada)).toBeNull();
    },
  );

  it('deve manter acertos nulo numa encerrada (a tela dira "Nota indisponivel", nunca 0)', () => {
    const item = paraItem(bruto(1, { acertos: null, nota: null }));

    expect(item?.acertos).toBeNull();
  });
});

describe('paraPagina', () => {
  it('deve descartar so os itens invalidos e contar quantos foram ocultados', () => {
    const resultado = paraPagina(pagina([bruto(1), 'lixo', bruto(2, { total: -3 }), bruto(3)]));

    expect(resultado?.itens.map((i) => i.id)).toEqual([uuid(1), uuid(3)]);
    expect(resultado?.ocultados).toBe(2);
  });

  it.each([
    ['conteudo texto', pagina('x')],
    ['conteudo nulo', pagina(null)],
    ['conteudo objeto', pagina({})],
    ['pagina negativa', pagina([], { pagina: -1 })],
    ['totalPaginas texto', pagina([], { totalPaginas: '2' })],
    ['totalElementos ausente', pagina([], { totalElementos: undefined })],
    ['corpo nulo', null],
    ['corpo texto', 'x'],
  ])('deve ser invalida quando %s (o envelope inteiro nao serve)', (_nome, corpo) => {
    expect(paraPagina(corpo)).toBeNull();
  });
});

describe('juntarPaginas (dedupe)', () => {
  const doBruto = (n: number) => paraItem(bruto(n)) as ItemDoHistorico;
  const pag = (ns: number[], ocultados = 0, extra = {}) => ({
    itens: ns.map(doBruto),
    ocultados,
    pagina: 0,
    totalPaginas: 2,
    totalElementos: 9,
    ...extra,
  });

  it('deve juntar na ordem de chegada e valer o primeiro quando o id se repete entre paginas', () => {
    const { itens } = juntarPaginas([pag([1, 2, 3]), pag([3, 4, 2, 5])]);

    expect(itens.map((i) => i.id)).toEqual([1, 2, 3, 4, 5].map(uuid));
  });

  it('deve somar os ocultados de todas as paginas', () => {
    expect(juntarPaginas([pag([1], 2), pag([2], 1)]).ocultados).toBe(3);
  });

  it('deve dar lista vazia sem paginas', () => {
    expect(juntarPaginas([])).toEqual({ itens: [], ocultados: 0 });
  });
});

describe('temProximaPagina (o "Carregar mais")', () => {
  const base = { itens: [], ocultados: 0, totalElementos: 0 };

  it('deve ter proxima quando pagina + 1 < totalPaginas', () => {
    expect(temProximaPagina({ ...base, pagina: 0, totalPaginas: 2 })).toBe(true);
    expect(temProximaPagina({ ...base, pagina: 1, totalPaginas: 3 })).toBe(true);
  });

  it('deve NAO ter proxima na ultima pagina (e quando nao ha pagina nenhuma)', () => {
    expect(temProximaPagina({ ...base, pagina: 1, totalPaginas: 2 })).toBe(false);
    expect(temProximaPagina({ ...base, pagina: 0, totalPaginas: 1 })).toBe(false);
    expect(temProximaPagina({ ...base, pagina: 0, totalPaginas: 0 })).toBe(false);
  });
});

describe('notaDoItem e acaoDoItem', () => {
  const item = (extra: Record<string, unknown>) => paraItem(bruto(1, extra)) as ItemDoHistorico;

  it('deve dar a nota "acertos de total" quando esta encerrada (a nota da ETEC e o numero de acertos)', () => {
    expect(notaDoItem(item({ acertos: 3, nota: 99, total: 5 }))).toEqual({
      tipo: 'nota',
      acertos: 3,
      total: 5,
    });
    expect(notaDoItem(item({ status: 'EXPIRADA', acertos: 0, nota: 0, total: 5 }))).toEqual({
      tipo: 'nota',
      acertos: 0,
      total: 5,
    });
  });

  it('deve NUNCA dar nota quando esta EM_ANDAMENTO', () => {
    expect(notaDoItem(item({ status: 'EM_ANDAMENTO', acertos: 4, nota: 4 }))).toEqual({
      tipo: 'nenhuma',
    });
  });

  it('deve dar "indisponivel" (nunca 0) quando acertos e nulo ou maior que o total', () => {
    expect(notaDoItem(item({ acertos: null, nota: null }))).toEqual({ tipo: 'indisponivel' });
    expect(notaDoItem(item({ acertos: 6, total: 5 }))).toEqual({ tipo: 'indisponivel' });
  });

  it('deve retomar so a EM_ANDAMENTO e ver o resultado so das encerradas', () => {
    expect(acaoDoItem(item({ status: 'EM_ANDAMENTO' }))).toBe('retomar');
    expect(acaoDoItem(item({ status: 'FINALIZADA' }))).toBe('verResultado');
    expect(acaoDoItem(item({ status: 'EXPIRADA' }))).toBe('verResultado');
  });
});

describe('resultadoDoHistorico (o unico lugar que le o status do erro)', () => {
  it('deve 403 virar semPermissao', () => {
    expect(resultadoDoHistorico(erro(403, 'ACESSO_NEGADO'))).toEqual({ tipo: 'semPermissao' });
  });

  it('deve 503 e 429 virarem ocupado e levar o Retry-After so como numero', () => {
    expect(resultadoDoHistorico(erro(503, 'RECURSO_OCUPADO', 5))).toEqual({
      tipo: 'ocupado',
      segundos: 5,
    });
    expect(resultadoDoHistorico(erro(429, null, null))).toEqual({
      tipo: 'ocupado',
      segundos: null,
    });
  });

  it.each([400, 401, 404, 409, 500, 502])('deve %i virar falhou', (status) => {
    expect(resultadoDoHistorico(erro(status))).toEqual({ tipo: 'falhou' });
  });

  it('deve tudo que nao e da API (rede, lixo) virar falhou', () => {
    expect(resultadoDoHistorico(new TypeError('Failed to fetch'))).toEqual({ tipo: 'falhou' });
    expect(resultadoDoHistorico(undefined)).toEqual({ tipo: 'falhou' });
  });
});

describe('formatarInstante', () => {
  it('deve formatar como dd/MM/yyyy HH:mm no fuso dado', () => {
    expect(formatarInstante('2026-12-08T17:02:00Z', 'UTC')).toBe('08/12/2026 17:02');
    expect(formatarInstante('2026-12-08T17:02:00Z', 'America/Sao_Paulo')).toBe('08/12/2026 14:02');
    expect(formatarInstante('2026-01-05T00:05:00Z', 'UTC')).toBe('05/01/2026 00:05');
  });

  it('deve dar vazio quando nao e data', () => {
    expect(formatarInstante('lixo')).toBe('');
  });
});

describe('rotas.ts (histórico)', () => {
  it('deve montar o caminho do historico e o modelo da rota', () => {
    expect(rotaDoHistorico()).toBe('/historico');
    expect(modeloDaRotaDoHistorico).toBe('historico');
    expect(ESTADO_VINDO_DO_HISTORICO).toEqual({ de: 'historico' });
    expect(rotaDoResultado('abc')).toBe('/tentativas/abc/resultado');
  });
});
