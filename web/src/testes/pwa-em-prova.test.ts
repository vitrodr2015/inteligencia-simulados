import { describe, expect, it } from 'vitest';
import { estaEmProva, podeAtualizar, type SituacaoDeProva } from '../pwa/emProva';
import { algumaTravaDeProva } from '../pwa/travas';
import { ehRotaDaProva } from '../rotas';

// A decisão "está em prova?" (D287): a função pura em TABELA, a leitura das travas do Web Locks e a rota da prova. Dados FICTÍCIOS.

const sit = (
  naRotaDaProva: boolean,
  respostasPendentes: number | null,
  algumaTravaDeProva: boolean,
): SituacaoDeProva => ({
  naRotaDaProva,
  respostasPendentes,
  algumaTravaDeProva,
});

describe('estaEmProva (tabela de todas as combinações das 3 condições)', () => {
  // [rota da prova, pendentes, trava de prova, em prova?]
  const tabela: [boolean, number | null, boolean, boolean][] = [
    [false, 0, false, false], // nada: pode atualizar
    [true, 0, false, true], // (1) só a rota da prova
    [false, 3, false, true], // (2) só a fila pendente
    [false, 0, true, true], // (3) só a trava de outra aba
    [true, 3, false, true],
    [true, 0, true, true],
    [false, 3, true, true],
    [true, 3, true, true], // as três
    [false, null, false, true], // leitura da fila falhou: na dúvida, em prova
    [true, null, true, true],
    [false, 1, false, true], // uma única resposta pendente já conta
  ];

  it.each(tabela)(
    'deve dar em prova = %s... rota=%s pendentes=%s trava=%s',
    (rota, pendentes, trava, esperado) => {
      expect(estaEmProva(sit(rota, pendentes, trava))).toBe(esperado);
      expect(podeAtualizar(sit(rota, pendentes, trava))).toBe(!esperado);
    },
  );
});

describe('ehRotaDaProva', () => {
  it('deve ser verdadeira so para /tentativas/:id (a prova e a tela final) e falsa para o resto', () => {
    for (const caminho of [
      '/tentativas/abc',
      '/tentativas/abc/',
      '/tentativas/00000000-0000-4000-8000-000000000007',
    ]) {
      expect(ehRotaDaProva(caminho), caminho).toBe(true);
    }
    for (const caminho of [
      '/',
      '/historico',
      '/entrar',
      '/tentativas',
      '/tentativas/',
      '/tentativas/abc/resultado',
      '/tentativas/abc/x/y',
      '/outra/tentativas/abc',
    ]) {
      expect(ehRotaDaProva(caminho), caminho).toBe(false);
    }
  });
});

describe('algumaTravaDeProva (so le o Web Locks)', () => {
  const com = (held: string[], pending: string[] = []) => ({
    query: async () => ({
      held: held.map((name) => ({ name })),
      pending: pending.map((name) => ({ name })),
    }),
  });

  it('deve ser verdadeira quando uma trava prova:* esta mantida ou pedida (esta aba ou outra)', async () => {
    expect(await algumaTravaDeProva(com(['prova:conta:tentativa']))).toBe(true);
    expect(await algumaTravaDeProva(com([], ['prova:conta:tentativa']))).toBe(true);
    expect(await algumaTravaDeProva(com(['outra', 'prova:a:b']))).toBe(true);
  });

  it('deve ser falsa sem trava de prova (listas vazias, outros nomes, nome nulo)', async () => {
    expect(await algumaTravaDeProva(com([]))).toBe(false);
    expect(await algumaTravaDeProva(com(['refresh:conta', 'provas'], ['x']))).toBe(false);
    expect(await algumaTravaDeProva({ query: async () => ({ held: [{ name: null }, {}] }) })).toBe(
      false,
    );
  });

  it('deve ser falsa quando nao ha Web Locks (sem query), como na 5b', async () => {
    expect(await algumaTravaDeProva(undefined)).toBe(false);
    expect(await algumaTravaDeProva(null)).toBe(false);
    expect(await algumaTravaDeProva({})).toBe(false);
    expect(await algumaTravaDeProva({ request: () => undefined })).toBe(false);
  });

  it('deve ser verdadeira quando a consulta FALHA (na duvida, nao atualiza)', async () => {
    expect(
      await algumaTravaDeProva({
        query: async () => {
          throw new Error('falhou');
        },
      }),
    ).toBe(true);
  });
});
