import { describe, expect, it } from 'vitest';
import {
  DURACAO_DA_PROVA_CURTA_MINUTOS,
  DURACAO_DA_PROVA_GRANDE_MINUTOS,
  EXPLICACOES_DA_SEMENTE,
  GABARITO_DA_SEMENTE,
  gerarQuestoesDaProvaGrande,
  QUESTOES_DA_PROVA_CURTA,
  QUESTOES_DA_PROVA_GRANDE,
} from '../../e2e/seed';

// A prova fictícia GRANDE da semente (fatia 8a): 50 questões geradas por código, que o validador do backend aceita (D12, D32, D98). Conteúdo FICTÍCIO.

const questoes = gerarQuestoesDaProvaGrande();
const MARCAS = ['b', 'u', 'i', 'sup', 'sub'];

/** O que sobra de um texto depois de tirar as seis marcas permitidas e as três entidades permitidas: nada de `<`, `>` nem `&` pode sobrar. */
const sobraDepoisDeTirarAsPermitidas = (texto: string) =>
  texto
    .replace(new RegExp(`</?(${MARCAS.join('|')})>`, 'g'), '')
    .replace(/<br>/g, '')
    .replace(/&(lt|gt|amp);/g, '');

describe('a prova grande da semente', () => {
  it('deve ter 50 questoes, 60 minutos, e a prova curta de 1 minuto com 3 questoes continuar existindo', () => {
    expect(QUESTOES_DA_PROVA_GRANDE).toBe(50);
    expect(questoes).toHaveLength(50);
    expect(DURACAO_DA_PROVA_GRANDE_MINUTOS).toBe(60);
    expect([DURACAO_DA_PROVA_CURTA_MINUTOS, QUESTOES_DA_PROVA_CURTA]).toEqual([1, 3]);
  });

  it('deve ser DETERMINISTICA: duas geracoes dao exatamente a mesma saida', () => {
    expect(gerarQuestoesDaProvaGrande()).toEqual(questoes);
    expect(JSON.stringify(gerarQuestoesDaProvaGrande())).toBe(JSON.stringify(questoes));
  });

  it('deve cada questao ter 5 opcoes distintas, nao vazias, e um gabarito de A a E que aponta para uma opcao', () => {
    for (const [i, q] of questoes.entries()) {
      expect(q.opcoes, `questao ${i + 1}`).toHaveLength(5);
      expect(new Set(q.opcoes).size, `questao ${i + 1}`).toBe(5);
      for (const opcao of q.opcoes) expect(opcao.trim(), `questao ${i + 1}`).not.toBe('');
      expect(['A', 'B', 'C', 'D', 'E'], `questao ${i + 1}`).toContain(q.gabarito);
    }
  });

  it('deve os enunciados ser todos diferentes (a identidade de cada questao e o numero; o hash nao repete)', () => {
    expect(new Set(questoes.map((q) => q.enunciado)).size).toBe(50);
  });

  it('deve usar SO as seis marcas permitidas e as entidades &lt; &gt; &amp; (nada de tag, atributo nem & solto)', () => {
    const textos = questoes.flatMap((q) => [
      q.enunciado,
      ...q.opcoes,
      ...(q.explicacao === undefined ? [] : [q.explicacao]),
    ]);

    for (const texto of textos) {
      const sobra = sobraDepoisDeTirarAsPermitidas(texto);
      expect(sobra, texto).not.toMatch(/[<>&]/);
    }
    expect(sobraDepoisDeTirarAsPermitidas('<script>x</script>')).toMatch(/[<>]/); // a própria regra pega o que não é permitido
    expect(sobraDepoisDeTirarAsPermitidas('<b onclick="x">a</b>')).toMatch(/[<>]/);
    expect(sobraDepoisDeTirarAsPermitidas('a & b')).toMatch(/&/);
  });

  it('deve ter exemplos de TODAS as seis marcas e das entidades nos enunciados', () => {
    const enunciados = questoes.map((q) => q.enunciado).join('\n');

    for (const marca of MARCAS) expect(enunciados, marca).toContain(`<${marca}>`);
    expect(enunciados).toContain('<br>');
    expect(enunciados).toContain('&lt;');
    expect(enunciados).toContain('&amp;');
  });

  it('deve espalhar o gabarito pelas cinco letras e ter exatamente 2 explicacoes (uma com <b> e <br>, outra so texto)', () => {
    const porLetra = Object.fromEntries(
      ['A', 'B', 'C', 'D', 'E'].map((l) => [l, questoes.filter((q) => q.gabarito === l).length]),
    );
    const explicadas = questoes.filter((q) => q.explicacao !== undefined);

    for (const total of Object.values(porLetra)) expect(total).toBe(10);
    expect(explicadas).toHaveLength(2);
    expect(
      explicadas.some((q) => q.explicacao?.includes('<b>') && q.explicacao.includes('<br>')),
    ).toBe(true);
    expect(explicadas.some((q) => !/[<&]/.test(q.explicacao ?? ''))).toBe(true);
  });

  it('deve ter UM enunciado bem longo, dentro do limite de 10.000 caracteres do contrato', () => {
    const longos = questoes.filter((q) => q.enunciado.length > 2000);

    expect(longos).toHaveLength(1);
    expect(longos[0]?.enunciado.length).toBeLessThan(10_000);
    for (const q of questoes) expect(q.enunciado.length).toBeLessThan(10_000);
  });

  it('deve as contas serem coerentes: a opcao marcada como certa e a resposta da conta simples', () => {
    const primeira = questoes[0]; // "Quanto é 13 − 3?"
    const certa = primeira?.opcoes['ABCDE'.indexOf(primeira.gabarito)];

    expect(primeira?.enunciado).toBe('Quanto é 13 − 3?');
    expect(certa).toBe('10');
  });
});

describe('a prova pequena da semente (a que os testes atuais usam) continua intacta', () => {
  it('deve manter o gabarito e as explicacoes conhecidos das 5 questoes', () => {
    expect(GABARITO_DA_SEMENTE).toEqual(['B', 'C', 'A', 'D', 'E']);
    expect(EXPLICACOES_DA_SEMENTE).toEqual([
      'Somar 2 e 3 dá <b>5</b>.<br>A letra B é a certa.',
      null,
      'Três vezes quatro é doze.',
      null,
      null,
    ]);
  });
});
