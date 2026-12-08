import { describe, expect, it } from 'vitest';
import { textos } from '../textos';
import { aindaAdotaveis, compararComOServidor } from '../tentativa/conferencia';
import { criarFilaEmMemoria } from '../tentativa/filaEmMemoria';

// A conferência ao abrir "Finalizar prova" (D265) e o que a fila faz com o valor do servidor. Conteúdo FICTÍCIO.

function criarFila(enviar: () => Promise<unknown> = () => Promise.resolve({})) {
  return criarFilaEmMemoria({
    contaId: 'conta-a',
    tentativaId: 't-1',
    contaAtual: () => 'conta-a',
    enviar: (questaoId, alternativa) => enviar().then(() => ({ questaoId, alternativa })),
  });
}
const IDS = ['q1', 'q2', 'q3'];

describe('compararComOServidor', () => {
  it('deve tratar como igual: mesma letra, mesmo null e ausente dos dois lados', () => {
    const fila = criarFila();
    fila.restaurar([
      { questaoId: 'q1', alternativa: 'A' },
      { questaoId: 'q2', alternativa: null },
    ]);

    const diferencas = compararComOServidor(fila, IDS, [
      { questaoId: 'q1', alternativa: 'A' },
      { questaoId: 'q2', alternativa: null },
    ]);

    expect(diferencas).toEqual([]); // q3 ausente em ambos
  });

  it('deve achar diferença: letra diferente, ausente de um lado só, e null contra letra', () => {
    const fila = criarFila();
    fila.restaurar([
      { questaoId: 'q1', alternativa: 'A' },
      { questaoId: 'q2', alternativa: null },
    ]);

    const diferencas = compararComOServidor(fila, IDS, [
      { questaoId: 'q1', alternativa: 'B' },
      { questaoId: 'q2', alternativa: 'C' },
      { questaoId: 'q3', alternativa: 'D' },
    ]);

    expect(diferencas).toEqual([
      { questaoId: 'q1', doServidor: 'B', daTela: 'A' },
      { questaoId: 'q2', doServidor: 'C', daTela: null },
      { questaoId: 'q3', doServidor: 'D', daTela: undefined },
    ]);
    expect(
      compararComOServidor(fila, ['q1'], []), // a tela tem 'A' salva e o servidor não tem nada
    ).toEqual([{ questaoId: 'q1', doServidor: undefined, daTela: 'A' }]);
  });

  it('NUNCA deve contar como diferença o que está pendente, em envio ou com erro', () => {
    const fila = criarFila(() => new Promise(() => undefined)); // o PUT nunca volta: fica "enviando"
    fila.registrar('q1', 'A');
    fila.registrar('q2', null);

    expect(fila.estadoDe('q1').estado).toBe('enviando');
    expect(
      compararComOServidor(fila, IDS, [
        { questaoId: 'q1', alternativa: 'C' },
        { questaoId: 'q2', alternativa: 'D' },
      ]),
    ).toEqual([]);
  });
});

describe('adotarDoServidor', () => {
  it('deve adotar o servidor como "salva" e tirar a resposta que o servidor não tem', () => {
    const fila = criarFila();
    fila.restaurar([{ questaoId: 'q1', alternativa: 'A' }]);

    fila.adotarDoServidor([
      { questaoId: 'q1', alternativa: undefined },
      { questaoId: 'q2', alternativa: 'C' },
      { questaoId: 'q3', alternativa: null },
    ]);

    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'vazia', escolha: undefined });
    expect(fila.estadoDe('q2')).toMatchObject({ estado: 'salva', escolha: 'C' });
    expect(fila.estadoDe('q3')).toMatchObject({ estado: 'salva', escolha: null });
    expect(fila.pendentes()).toEqual([]);
  });

  it('NUNCA deve sobrescrever escolha pendente, em envio ou com erro, e não deve enviar nada', () => {
    let puts = 0;
    const fila = criarFila(() => {
      puts += 1;
      return new Promise(() => undefined);
    });
    fila.registrar('q1', 'A'); // em envio

    fila.adotarDoServidor([{ questaoId: 'q1', alternativa: 'C' }]);

    expect(fila.estadoDe('q1')).toMatchObject({ estado: 'enviando', escolha: 'A' });
    expect(puts).toBe(1);
  });
});

describe('aindaAdotaveis (o que mudou depois da conferência não é trocado)', () => {
  it('deve descartar a diferença cuja escolha confirmada na tela já não é a da conferência', () => {
    const fila = criarFila();
    fila.restaurar([{ questaoId: 'q1', alternativa: 'A' }]);
    const diferencas = compararComOServidor(fila, ['q1'], [{ questaoId: 'q1', alternativa: 'C' }]);
    expect(aindaAdotaveis(fila, diferencas)).toEqual(diferencas); // nada mudou: ainda vale

    fila.adotarDoServidor([{ questaoId: 'q1', alternativa: 'E' }]); // a tela mudou depois

    expect(aindaAdotaveis(fila, diferencas)).toEqual([]);
  });

  it('deve descartar a diferença cuja questão ficou pendente depois', () => {
    const fila = criarFila(() => new Promise(() => undefined));
    const diferencas = compararComOServidor(fila, ['q1'], [{ questaoId: 'q1', alternativa: 'C' }]);
    fila.registrar('q1', 'B'); // o aluno respondeu depois da conferência

    expect(aindaAdotaveis(fila, diferencas)).toEqual([]);
  });
});

describe('formatos dos textos da confirmação e da tela final', () => {
  it('deve montar a lista de questões: "2", "2 e 5", "2, 5 e 7"', () => {
    expect(textos.tentativa.lista([2])).toBe('2');
    expect(textos.tentativa.lista([2, 5])).toBe('2 e 5');
    expect(textos.tentativa.lista([2, 5, 7])).toBe('2, 5 e 7');
  });

  it('deve formatar o número em pt-BR com no máximo 2 casas decimais, sem calcular nada', () => {
    expect(textos.tentativa.numero(7)).toBe('7');
    expect(textos.tentativa.numero(1234)).toBe('1.234');
    expect(textos.tentativa.numero(7.5)).toBe('7,5');
    expect(textos.tentativa.numero(7.456)).toBe('7,46');
    expect(textos.tentativa.numero(0)).toBe('0');
  });

  it('deve ter o plural certo nas respostas não contadas', () => {
    expect(textos.tentativa.final.naoContadas(1, '3')).toBe(
      '1 resposta não foi contada (questão 3).',
    );
    expect(textos.tentativa.final.naoContadas(2, '2 e 5')).toBe(
      '2 respostas não foram contadas (questões 2 e 5).',
    );
  });
});
