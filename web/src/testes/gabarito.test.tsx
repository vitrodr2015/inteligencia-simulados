import { render } from '@testing-library/react';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { components } from '../api/schema';
import { Alternativas } from '../questao/Alternativas';
import { Enunciado } from '../questao/Enunciado';
import { ImagemDaQuestao } from '../questao/ImagemDaQuestao';
import { paraTela } from '../questao/paraTela';
import { TextoDeApoio } from '../questao/TextoDeApoio';

// O gabarito NUNCA chega à tela da prova (D252). Conteúdo FICTÍCIO.

type QuestaoDaTentativa = components['schemas']['QuestaoDaTentativaResponse'];
type AlternativaDaTentativa = components['schemas']['AlternativaDaTentativaResponse'];
type RespostaDaTentativa = components['schemas']['RespostaDaTentativaResponse'];

const MARCADORES = ['GAB-MARCADOR-42', 'EXPL-MARCADOR-42', 'COR-MARCADOR-42', 'NOTA-MARCADOR-42'];

/** Uma questão de um servidor "hostil": traz, por engano, tudo o que NÃO pode chegar à tela. */
const QUESTAO_HOSTIL = {
  ordem: 2,
  questaoId: '00000000-0000-4000-8000-000000000002',
  versao: 1,
  grupoApoio: 1,
  textoApoio: 'Leia a frase fictícia.',
  imagemUrl: 'https://exemplo.invalid/figura.png',
  enunciado: 'Quanto é 2 + 3?',
  alternativas: [
    { letra: 'A', texto: '4', gabarito: 'GAB-MARCADOR-42', correta: 'COR-MARCADOR-42' },
    { letra: 'B', texto: '5', explicacao: 'EXPL-MARCADOR-42', correta: true },
    { letra: 'C', texto: '6' },
    { letra: 'D', texto: '7' },
    { letra: 'E', texto: '8' },
  ],
  gabarito: 'GAB-MARCADOR-42',
  explicacao: 'EXPL-MARCADOR-42',
  correta: 'COR-MARCADOR-42',
  nota: 'NOTA-MARCADOR-42',
  'data-gabarito': 'GAB-MARCADOR-42',
} as unknown as QuestaoDaTentativa;

/** Todo o texto e todo valor de atributo que existem na árvore do DOM. */
function tudoQueEstaNoDom(raiz: Element): string {
  const pedacos: string[] = [raiz.textContent ?? ''];
  for (const elemento of [raiz, ...raiz.querySelectorAll('*')]) {
    for (const atributo of elemento.attributes) pedacos.push(atributo.name, atributo.value);
  }
  return pedacos.join('\n');
}

describe('o gabarito nunca chega à tela', () => {
  it('deve montar o view-model por LISTA BRANCA (só os campos permitidos, e só letra e texto nas alternativas)', () => {
    const questao = paraTela(QUESTAO_HOSTIL);

    expect(Object.keys(questao).sort()).toEqual(
      ['alternativas', 'enunciado', 'imagemUrl', 'ordem', 'questaoId', 'textoApoio'].sort(),
    );
    for (const alternativa of questao.alternativas) {
      expect(Object.keys(alternativa).sort()).toEqual(['letra', 'texto']);
    }
    expect(questao.alternativas.map((a) => a.letra)).toEqual(['A', 'B', 'C', 'D', 'E']);
    const serializado = JSON.stringify(questao);
    for (const marcador of MARCADORES) expect(serializado).not.toContain(marcador);
  });

  it('deve não mostrar gabarito, explicação nem "correta" em nenhum componente (texto, atributo ou aria-label)', () => {
    const questao = paraTela(QUESTAO_HOSTIL);

    const { container } = render(
      <section>
        <TextoDeApoio questao={questao} />
        <Enunciado questao={questao} id="enunciado" />
        <Alternativas
          alternativas={questao.alternativas}
          nome="q2"
          rotuloId="enunciado"
          selecionada="B"
        />
        <ImagemDaQuestao
          numero={questao.ordem}
          url={questao.imagemUrl}
          estado={{ tipo: 'ok' }}
          aoTentarDeNovo={() => undefined}
        />
      </section>,
    );
    const dom = tudoQueEstaNoDom(container);

    for (const marcador of MARCADORES) expect(dom).not.toContain(marcador);
    expect(dom).not.toMatch(/gabarito|explica[cç][aã]o/i);
    expect(dom).toContain('Quanto é 2 + 3?'); // o que deve aparecer, aparece
    expect(dom).toContain('5');
  });

  it('deve tolerar uma questão malformada sem lançar erro (campos ausentes ou de tipo errado)', () => {
    const malformada = {
      ordem: 'x',
      questaoId: 7,
      enunciado: null,
      textoApoio: 5,
      imagemUrl: {},
      alternativas: [null, 'texto', { letra: 1, texto: [] }, { letra: 'A', texto: 'ok' }],
    } as unknown as QuestaoDaTentativa;

    const questao = paraTela(malformada);

    expect(questao).toEqual({
      ordem: 0,
      questaoId: '',
      enunciado: '',
      textoApoio: null,
      imagemUrl: null,
      alternativas: [
        { letra: '', texto: '' },
        { letra: '', texto: '' },
        { letra: '', texto: '' },
        { letra: 'A', texto: 'ok' },
      ],
    });
    expect(
      paraTela({ ...malformada, alternativas: 'nada' } as unknown as QuestaoDaTentativa)
        .alternativas,
    ).toEqual([]);
  });

  it('deve cair se o tipo da questão da tentativa um dia ganhar gabarito, explicação ou "correta" (teste de tipo)', () => {
    // Estas linhas valem na verificação de tipos (npm run tipos): se o contrato gerado passar a ter o campo, a compilação falha.
    expectTypeOf<QuestaoDaTentativa>().not.toHaveProperty('gabarito');
    expectTypeOf<QuestaoDaTentativa>().not.toHaveProperty('explicacao');
    expectTypeOf<QuestaoDaTentativa>().not.toHaveProperty('correta');
    expectTypeOf<AlternativaDaTentativa>().not.toHaveProperty('gabarito');
    expectTypeOf<AlternativaDaTentativa>().not.toHaveProperty('explicacao');
    expectTypeOf<AlternativaDaTentativa>().not.toHaveProperty('correta');
    expectTypeOf<RespostaDaTentativa>().not.toHaveProperty('correta');
    expectTypeOf<RespostaDaTentativa>().not.toHaveProperty('gabarito');
    // E o que a tela usa existe com o tipo esperado.
    expectTypeOf<QuestaoDaTentativa>().toHaveProperty('enunciado').toEqualTypeOf<string>();
    expect(true).toBe(true);
  });
});
