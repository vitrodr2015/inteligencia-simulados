import { describe, expect, it } from 'vitest';
import {
  acaoDoItem,
  juntarPaginas,
  notaDoItem,
  paraPagina,
  temProximaPagina,
  type PaginaDoHistorico,
} from '../historico/paraHistorico';

// Propriedade da fatia 6b: 1000 cenários aleatórios (gerador próprio, sem biblioteca) contra o view-model, a junção das páginas, a nota,
// a ação e o "Carregar mais". Se falhar, a mensagem leva a SEMENTE e o número do CENÁRIO para repetir.

const SEMENTE = 20261215;
const CENARIOS = 1000;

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
const STATUS = ['EM_ANDAMENTO', 'FINALIZADA', 'EXPIRADA'] as const;

describe('historico: propriedade (1000 cenarios, semente 20261215)', () => {
  it('deve a ordem, o dedupe, a nota, a acao e o "Carregar mais" valerem em qualquer sequencia de paginas', () => {
    const sorteio = mulberry32(SEMENTE);
    const inteiro = (de: number, ate: number) => de + Math.floor(sorteio() * (ate - de + 1));

    for (let cenario = 0; cenario < CENARIOS; cenario++) {
      const onde = `semente ${SEMENTE}, cenário ${cenario}`;
      const totalDePaginas = inteiro(1, 5);
      // Um conjunto de ids; as páginas sorteiam ids (com repetição entre páginas) e itens inválidos.
      const conjunto = inteiro(1, 40);
      const bruto = new Map<number, Record<string, unknown>>();
      const paginas: PaginaDoHistorico[] = [];
      const ordemEsperada: string[] = [];
      let invalidosEsperados = 0;

      for (let p = 0; p < totalDePaginas; p++) {
        const conteudo: unknown[] = [];
        const quantos = inteiro(0, 8);
        for (let k = 0; k < quantos; k++) {
          if (sorteio() < 0.12) {
            conteudo.push(sorteio() < 0.5 ? 'lixo' : { id: uuid(1), total: -1 });
            invalidosEsperados++;
            continue;
          }
          const n = inteiro(1, conjunto);
          let item = bruto.get(n);
          if (item === undefined) {
            const status = STATUS[inteiro(0, 2)]!;
            const total = inteiro(0, 50);
            const sorteouAcertos = sorteio();
            item = {
              id: uuid(n),
              provaId: uuid(9000),
              tituloDaProva: `Prova ${n}`,
              status,
              iniciadaEm: '2026-12-08T12:00:00Z',
              prazoEm: '2026-12-08T13:00:00Z',
              finalizadaEm: status === 'EM_ANDAMENTO' ? null : '2026-12-08T12:30:00Z',
              // acertos nulo, maior que o total ou válido; em andamento o servidor às vezes manda valor (hostil)
              acertos:
                sorteouAcertos < 0.15
                  ? null
                  : sorteouAcertos < 0.25
                    ? total + 1
                    : inteiro(0, total),
              nota: inteiro(0, 50),
              total,
              extra: 'ignorado',
            };
            bruto.set(n, item);
          }
          conteudo.push(item);
          if (!ordemEsperada.includes(uuid(n))) ordemEsperada.push(uuid(n));
        }
        const convertida = paraPagina({
          conteudo,
          pagina: p,
          tamanho: 20,
          totalElementos: 123,
          totalPaginas: totalDePaginas,
        });
        expect(convertida, onde).not.toBeNull();
        paginas.push(convertida as PaginaDoHistorico);
      }

      const { itens, ocultados } = juntarPaginas(paginas);

      // (a) cada id UMA vez, na ordem de chegada
      expect(
        itens.map((i) => i.id),
        onde,
      ).toEqual(ordemEsperada);
      expect(ocultados, onde).toBe(invalidosEsperados);

      for (const item of itens) {
        const original = [...bruto.values()].find((b) => b.id === item.id)!;
        const nota = notaDoItem(item);
        const acao = acaoDoItem(item);
        if (item.status === 'EM_ANDAMENTO') {
          // (b) em andamento nunca tem nota nem "Ver resultado"
          expect(nota, onde).toEqual({ tipo: 'nenhuma' });
          expect(acao, onde).toBe('retomar');
        } else {
          // (d) a ação bate com o status
          expect(acao, onde).toBe('verResultado');
          // (c) a nota exibida é SEMPRE acertos de total da API (nunca recalculada, nunca 0 inventado)
          const acertos = original.acertos as number | null;
          const total = original.total as number;
          if (acertos === null || acertos > total)
            expect(nota, onde).toEqual({ tipo: 'indisponivel' });
          else expect(nota, onde).toEqual({ tipo: 'nota', acertos, total });
        }
      }

      // (e) o "Carregar mais" existe se e só se há próxima página (pela última página carregada)
      for (let p = 0; p < paginas.length; p++) {
        expect(temProximaPagina(paginas[p]!), onde).toBe(p + 1 < totalDePaginas);
      }
    }
  });
});
