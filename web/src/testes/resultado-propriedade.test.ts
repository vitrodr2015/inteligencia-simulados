import { describe, expect, it } from 'vitest';
import type { QuestaoParaTela } from '../questao/paraTela';
import {
  estadoDaLinha,
  filtrar,
  juntar,
  paraResultado,
  type EstadoDaQuestao,
} from '../resultado/paraResultado';

// Propriedade da fatia 6a: 1000 cenários aleatórios (gerador próprio, sem biblioteca) contra o view-model, a junção e o filtro.
// Se falhar, a mensagem leva a SEMENTE e o número do CENÁRIO para repetir.

const SEMENTE = 20261214;
const CENARIOS = 1000;
const LETRAS = ['A', 'B', 'C', 'D', 'E'] as const;

function mulberry32(semente: number) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('resultado: propriedade (1000 cenarios, semente 20261214)', () => {
  it('deve a juncao, os numeros, o filtro e o estado valerem em qualquer resultado coerente', () => {
    const sorteio = mulberry32(SEMENTE);
    const inteiro = (de: number, ate: number) => de + Math.floor(sorteio() * (ate - de + 1));

    for (let cenario = 0; cenario < CENARIOS; cenario++) {
      const onde = `semente ${SEMENTE}, cenário ${cenario}`;
      const n = inteiro(1, 50);
      const questoes: QuestaoParaTela[] = [];
      const itens: Record<string, unknown>[] = [];
      let acertos = 0;
      let erros = 0;
      let emBranco = 0;
      const esperado: EstadoDaQuestao[] = [];

      for (let i = 1; i <= n; i++) {
        const questaoId = uuid(1000 * cenario + i);
        questoes.push({
          ordem: i,
          questaoId,
          enunciado: `E${i}`,
          textoApoio: null,
          imagemUrl: null,
          alternativas: LETRAS.map((letra) => ({ letra, texto: letra })),
        });
        const gabarito = LETRAS[inteiro(0, 4)]!;
        const sorteou = sorteio();
        const marcada = sorteou < 0.2 ? null : sorteou < 0.55 ? gabarito : LETRAS[inteiro(0, 4)]!;
        const correta = marcada !== null && marcada === gabarito;
        if (marcada === null) emBranco++;
        else if (correta) acertos++;
        else erros++;
        esperado.push(marcada === null ? 'emBranco' : correta ? 'certa' : 'errada');
        itens.push({
          ordem: i,
          questaoId,
          alternativaMarcada: marcada,
          gabarito,
          correta,
          explicacao: sorteio() < 0.5 ? null : `Explicação ${i}`,
        });
      }
      // Itens embaralhados (Fisher-Yates com o mesmo gerador).
      for (let i = itens.length - 1; i > 0; i--) {
        const j = inteiro(0, i);
        [itens[i], itens[j]] = [itens[j]!, itens[i]!];
      }
      // Os números da API NÃO precisam bater com a contagem dos itens: a tela nunca os recalcula (b).
      const bruto = {
        nota: acertos + 7,
        total: n + 3,
        acertos: acertos + 1,
        erros: erros + 2,
        emBranco: emBranco + 4,
        itens,
      };

      const resultado = paraResultado(bruto);
      expect(resultado, onde).not.toBeNull();
      if (resultado === null) continue;
      // (b) os números são os da API, nunca recalculados
      expect(
        [resultado.nota, resultado.total, resultado.acertos, resultado.erros, resultado.emBranco],
        onde,
      ).toEqual([acertos + 7, n + 3, acertos + 1, erros + 2, emBranco + 4]);

      const { linhas, divergente } = juntar(questoes, resultado);
      expect(divergente, onde).toBe(false);
      // (a) cada item aparece UMA vez e na posição certa, pelo questaoId
      expect(linhas, onde).toHaveLength(n);
      const vistos = new Set<string>();
      linhas.forEach((linha, indice) => {
        expect(linha.numero, onde).toBe(indice + 1);
        expect(linha.item?.questaoId, onde).toBe(questoes[indice]!.questaoId);
        vistos.add(linha.item!.questaoId);
        // (d) o estado em texto bate com as letras
        expect(estadoDaLinha(linha), `${onde}, questão ${indice + 1}`).toBe(esperado[indice]);
      });
      expect(vistos.size, onde).toBe(n);

      // (c) o filtro devolve EXATAMENTE as erradas e em branco, na ordem da prova
      const queEsperava = esperado.flatMap((estado, indice) =>
        estado === 'certa' ? [] : [indice],
      );
      expect(filtrar(linhas, 'erradas'), onde).toEqual(queEsperava);
      expect(filtrar(linhas, 'todas'), onde).toEqual(questoes.map((_q, indice) => indice));
    }
  });
});
