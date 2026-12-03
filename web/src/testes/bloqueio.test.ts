import { describe, expect, it } from 'vitest';
import { criarBloqueio } from '../sessao/bloqueio';
import { criarGerenciadorDeMentira } from './ajudas';

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

function monitorar() {
  let ativas = 0;
  let maximo = 0;
  const ordem: string[] = [];
  return {
    ordem,
    get maximo() {
      return maximo;
    },
    tarefa: (nome: string, ms: number) => async () => {
      ativas++;
      maximo = Math.max(maximo, ativas);
      ordem.push(`inicio ${nome}`);
      await esperar(ms);
      ordem.push(`fim ${nome}`);
      ativas--;
      return nome;
    },
  };
}

describe('bloqueio do refresh', () => {
  it('deve delegar ao navigator.locks, em modo exclusivo e com o nome pedido', async () => {
    const gerenciador = criarGerenciadorDeMentira();
    const bloqueio = criarBloqueio(gerenciador);

    expect(await bloqueio('nome-a', async () => 'ok')).toBe('ok');
    expect(gerenciador.pedidos).toEqual(['nome-a']);
  });

  it('deve rodar uma tarefa de cada vez com o navigator.locks (dublê)', async () => {
    const m = monitorar();
    const bloqueio = criarBloqueio(criarGerenciadorDeMentira());

    await Promise.all([
      bloqueio('x', m.tarefa('a', 15)),
      bloqueio('x', m.tarefa('b', 5)),
      bloqueio('x', m.tarefa('c', 1)),
    ]);

    expect(m.maximo).toBe(1);
    expect(m.ordem).toEqual(['inicio a', 'fim a', 'inicio b', 'fim b', 'inicio c', 'fim c']);
  });

  it('deve rodar uma tarefa de cada vez e em ordem no fallback (sem navigator.locks)', async () => {
    const m = monitorar();
    const bloqueio = criarBloqueio(undefined);

    await Promise.all([
      bloqueio('x', m.tarefa('a', 15)),
      bloqueio('x', m.tarefa('b', 5)),
      bloqueio('x', m.tarefa('c', 1)),
    ]);

    expect(m.maximo).toBe(1);
    expect(m.ordem).toEqual(['inicio a', 'fim a', 'inicio b', 'fim b', 'inicio c', 'fim c']);
  });

  it('deve deixar nomes diferentes andarem juntos no fallback', async () => {
    const m = monitorar();
    const bloqueio = criarBloqueio(undefined);

    await Promise.all([bloqueio('x', m.tarefa('a', 15)), bloqueio('y', m.tarefa('b', 15))]);

    expect(m.maximo).toBe(2);
  });

  it('deve seguir com a fila do fallback depois de uma tarefa que falha', async () => {
    const bloqueio = criarBloqueio(undefined);

    const falha = bloqueio('x', async () => {
      throw new Error('falhou de propósito');
    });
    const seguinte = bloqueio('x', async () => 'rodou');

    await expect(falha).rejects.toThrow('falhou de propósito');
    expect(await seguinte).toBe('rodou');
  });
});
