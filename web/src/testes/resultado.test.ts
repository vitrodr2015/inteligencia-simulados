import { describe, expect, it } from 'vitest';
import { ErroDaApi } from '../api/erro';
import type { QuestaoParaTela } from '../questao/paraTela';
import {
  estadoDaLinha,
  filtrar,
  juntar,
  paraResultado,
  type ResultadoParaTela,
} from '../resultado/paraResultado';
import { resultadoDaBusca } from '../resultado/resultadoDaBusca';
import { modeloDaRotaDoResultado, rotaDaProva, rotaDasProvas, rotaDoResultado } from '../rotas';

// Unidades da fatia 6a: o view-model do resultado, o mapeador de erros, a junção, o filtro e as rotas. Dados FICTÍCIOS.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function item(
  n: number,
  gabarito: string,
  marcada: string | null,
  explicacao: string | null = null,
) {
  return {
    ordem: n,
    questaoId: uuid(100 + n),
    alternativaMarcada: marcada,
    gabarito,
    correta: marcada !== null && marcada === gabarito,
    explicacao,
  };
}

function corpo(extra: Record<string, unknown> = {}) {
  return {
    nota: 1,
    total: 3,
    acertos: 1,
    erros: 1,
    emBranco: 1,
    itens: [item(1, 'B', 'B'), item(2, 'C', 'A'), item(3, 'A', null)],
    ...extra,
  };
}

function questao(n: number): QuestaoParaTela {
  return {
    ordem: n,
    questaoId: uuid(100 + n),
    enunciado: `Enunciado ${n}`,
    textoApoio: null,
    imagemUrl: null,
    alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({ letra, texto: `Opção ${letra}` })),
  };
}

function valido(bruto: unknown): ResultadoParaTela {
  const resultado = paraResultado(bruto);
  if (resultado === null) throw new Error('era para ser válido');
  return resultado;
}

describe('paraResultado (lista branca)', () => {
  it('deve copiar so os campos conhecidos e dar o estado de cada item quando o corpo e valido', () => {
    const resultado = valido(corpo());

    expect(resultado).toEqual({
      nota: 1,
      total: 3,
      acertos: 1,
      erros: 1,
      emBranco: 1,
      itens: [
        {
          questaoId: uuid(101),
          ordem: 1,
          gabarito: 'B',
          marcada: 'B',
          estado: 'certa',
          explicacao: null,
        },
        {
          questaoId: uuid(102),
          ordem: 2,
          gabarito: 'C',
          marcada: 'A',
          estado: 'errada',
          explicacao: null,
        },
        {
          questaoId: uuid(103),
          ordem: 3,
          gabarito: 'A',
          marcada: null,
          estado: 'emBranco',
          explicacao: null,
        },
      ],
    });
  });

  it('deve ignorar qualquer campo extra do servidor (no resultado e nos itens)', () => {
    const hostil = corpo({
      tempoGastoMs: 1234,
      html: '<script>x</script>',
      itens: [{ ...item(1, 'B', 'B'), tempoGastoMs: 99, gabaritoOficial: 'Z', onclick: 'x()' }],
    });
    const resultado = valido({ ...hostil, gabaritoOficial: 'Z' });

    expect(Object.keys(resultado).sort()).toEqual(
      ['acertos', 'emBranco', 'erros', 'itens', 'nota', 'total'].sort(),
    );
    expect(Object.keys(resultado.itens[0] ?? {}).sort()).toEqual(
      ['estado', 'explicacao', 'gabarito', 'marcada', 'ordem', 'questaoId'].sort(),
    );
    expect(JSON.stringify(resultado)).not.toContain('1234');
    expect(JSON.stringify(resultado)).not.toContain('Z');
  });

  it.each([
    ['nota negativa', { nota: -1 }],
    ['total decimal', { total: 2.5 }],
    ['acertos texto', { acertos: '1' }],
    ['erros ausente', { erros: undefined }],
    ['emBranco nulo', { emBranco: null }],
    ['total NaN', { total: Number.NaN }],
  ])('deve o resultado inteiro ser invalido quando %s', (_nome, extra) => {
    expect(paraResultado(corpo(extra))).toBeNull();
  });

  it.each([['texto'], [null], [42], [{}]])(
    'deve o resultado ser invalido quando itens nao e uma lista (%j)',
    (itens) => {
      expect(paraResultado(corpo({ itens }))).toBeNull();
    },
  );

  it.each([null, undefined, 'x', 7, []])('deve ser invalido quando o corpo e %j', (bruto) => {
    expect(paraResultado(bruto)).toBeNull();
  });

  it('deve um item incoerente virar indisponivel (sem gabarito) e os outros seguirem', () => {
    const resultado = valido(
      corpo({
        itens: [
          { ...item(1, 'B', 'B'), gabarito: 'BC' }, // duas letras
          { ...item(2, 'C', 'A'), correta: true }, // correta contradiz as letras
          { ...item(3, 'A', null), correta: true }, // em branco não pode ser correta
          { ...item(4, 'D', 'Z') }, // marcada fora de A a E
          { ...item(5, 'a', 'a') }, // minúscula
          item(6, 'E', 'E'),
        ],
      }),
    );

    expect(resultado.itens.map((i) => ('indisponivel' in i ? 'x' : i.estado))).toEqual([
      'x',
      'x',
      'x',
      'x',
      'x',
      'certa',
    ]);
    expect(JSON.stringify(resultado.itens.slice(0, 5))).not.toMatch(/"gabarito"/);
  });

  it('deve descartar o item sem questaoId e tratar explicacao que nao e texto como ausente', () => {
    const resultado = valido(
      corpo({
        itens: [
          { ...item(1, 'B', 'B'), questaoId: undefined },
          { ...item(2, 'C', 'C'), explicacao: { a: 1 } },
          { ...item(3, 'A', 'A'), explicacao: '' },
          { ...item(4, 'A', 'A'), explicacao: 'Texto <b>ok</b>' },
          null,
          'solto',
        ],
      }),
    );

    expect(resultado.itens).toHaveLength(3);
    const explicacoes = resultado.itens.map((i) => ('indisponivel' in i ? '?' : i.explicacao));
    expect(explicacoes).toEqual([null, null, 'Texto <b>ok</b>']);
  });
});

describe('resultadoDaBusca (o unico lugar que le status e codigo)', () => {
  const erro = (status: number, codigo: string | null, segundos: number | null = null) =>
    new ErroDaApi(status, codigo as never, { esperarSegundos: segundos });

  it('deve dar carregado quando recebe o resultado ja convertido', () => {
    const resultado = valido(corpo());
    expect(resultadoDaBusca(resultado)).toEqual({ tipo: 'carregado', resultado });
  });

  it.each([
    [404, 'TENTATIVA_NAO_ENCONTRADA', 'naoEncontrado'],
    [409, 'TENTATIVA_EM_ANDAMENTO', 'emAndamento'],
    [403, 'ACESSO_NEGADO', 'semPermissao'],
    [403, null, 'semPermissao'],
    [401, 'TOKEN_INVALIDO', 'falhou'],
    [404, 'RECURSO_NAO_ENCONTRADO', 'falhou'],
    [409, 'CONFLITO', 'falhou'],
    [500, 'ERRO_INTERNO', 'falhou'],
    [502, null, 'falhou'],
    [400, 'PARAMETRO_INVALIDO', 'falhou'],
  ])('deve %i %s virar %s', (status, codigo, tipo) => {
    expect(resultadoDaBusca(erro(status, codigo)).tipo).toBe(tipo);
  });

  it('deve 503 e 429 virarem ocupado e levar o Retry-After so como numero para o texto', () => {
    expect(resultadoDaBusca(erro(503, 'RECURSO_OCUPADO', 5))).toEqual({
      tipo: 'ocupado',
      segundos: 5,
    });
    expect(resultadoDaBusca(erro(429, 'LIMITE_EXCEDIDO'))).toEqual({
      tipo: 'ocupado',
      segundos: null,
    });
  });

  it('deve tudo que nao e da API (rede, lixo) virar falhou', () => {
    expect(resultadoDaBusca(new TypeError('Failed to fetch')).tipo).toBe('falhou');
    expect(resultadoDaBusca(undefined).tipo).toBe('falhou');
    expect(resultadoDaBusca({ nota: 'x' }).tipo).toBe('falhou');
  });
});

describe('juntar (pelo questaoId, nunca pela posicao)', () => {
  it('deve achar o item certo mesmo com os itens embaralhados', () => {
    const resultado = valido(
      corpo({ itens: [item(3, 'A', null), item(1, 'B', 'B'), item(2, 'C', 'A')] }),
    );
    const { linhas, divergente } = juntar([questao(1), questao(2), questao(3)], resultado);

    expect(divergente).toBe(false);
    expect(linhas.map((l) => l.numero)).toEqual([1, 2, 3]);
    expect(linhas.map((l) => estadoDaLinha(l))).toEqual(['certa', 'errada', 'emBranco']);
  });

  it('deve o item sem questao ser descartado e a questao sem item ficar sem estado, avisando a divergencia', () => {
    const resultado = valido(corpo({ itens: [item(1, 'B', 'B'), item(9, 'A', 'A')] }));
    const { linhas, divergente } = juntar([questao(1), questao(2)], resultado);

    expect(divergente).toBe(true);
    expect(linhas).toHaveLength(2);
    expect(estadoDaLinha(linhas[0]!)).toBe('certa');
    expect(linhas[1]!.item).toBeNull();
    expect(estadoDaLinha(linhas[1]!)).toBeNull();
  });

  it('deve usar o primeiro item quando o questaoId se repete', () => {
    const resultado = valido(corpo({ itens: [item(1, 'B', 'B'), item(1, 'B', 'A')] }));
    const { linhas } = juntar([questao(1)], resultado);

    expect(estadoDaLinha(linhas[0]!)).toBe('certa');
  });
});

describe('filtrar', () => {
  const resultado = valido(
    corpo({
      itens: [
        item(1, 'B', 'B'),
        item(2, 'C', 'A'),
        item(3, 'A', null),
        { ...item(4, 'D', 'D'), gabarito: 'XX' }, // indisponível
      ],
    }),
  );
  const { linhas } = juntar(
    [questao(1), questao(2), questao(3), questao(4), questao(5)],
    resultado,
  );

  it('deve "todas" devolver todas as posicoes', () => {
    expect(filtrar(linhas, 'todas')).toEqual([0, 1, 2, 3, 4]);
  });

  it('deve "erradas" devolver so as erradas e em branco, na ordem da prova (indisponivel e sem item ficam de fora)', () => {
    expect(filtrar(linhas, 'erradas')).toEqual([1, 2]);
  });

  it('deve dar lista vazia quando o aluno gabaritou', () => {
    const tudoCerto = valido(corpo({ itens: [item(1, 'B', 'B'), item(2, 'C', 'C')] }));
    const juntas = juntar([questao(1), questao(2)], tudoCerto);

    expect(filtrar(juntas.linhas, 'erradas')).toEqual([]);
  });
});

describe('rotas.ts', () => {
  it('deve montar os caminhos das telas', () => {
    expect(rotaDasProvas()).toBe('/');
    expect(rotaDaProva('abc')).toBe('/tentativas/abc');
    expect(rotaDoResultado('abc')).toBe('/tentativas/abc/resultado');
    expect(modeloDaRotaDoResultado).toBe('tentativas/:id/resultado');
  });
});
