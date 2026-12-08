import { describe, expect, it } from 'vitest';
import { criarPosseDaProva, nomeDoLockDaProva } from '../sessao/posseDaProva';
import { criarLocksFalsos } from './ajudas';

// A posse da prova (fatia 5b, D270): UMA aba por prova com Web Locks. Duas "abas" = duas posses sobre o MESMO gerenciador de locks
// falso. Dados FICTÍCIOS.

const CONTA = 'conta-a';
const TENTATIVA = 'tentativa-1';

/** Deixa as promessas dos locks andarem (os pedidos e as concessões são assíncronos). */
async function girar(rodadas = 10) {
  for (let n = 0; n < rodadas; n++) await Promise.resolve();
  await new Promise<void>((resolver) => setImmediate(resolver));
}

describe('posse da prova com Web Locks', () => {
  it('deve dar o nome do lock com a conta e a tentativa', () => {
    expect(nomeDoLockDaProva('c1', 't1')).toBe('prova:c1:t1');
  });

  it('deve a PRIMEIRA aba ser dona e a SEGUNDA ficar "outra", sem lock nenhum para ela', async () => {
    const locks = criarLocksFalsos();
    const primeira = criarPosseDaProva(locks, CONTA, TENTATIVA);
    const segunda = criarPosseDaProva(locks, CONTA, TENTATIVA);

    expect(primeira.estado()).toBe('verificando'); // nada acontece antes de adquirir()
    primeira.adquirir();
    await girar();
    segunda.adquirir();
    await girar();

    expect(primeira.estado()).toBe('dona');
    expect(segunda.estado()).toBe('outra');
    expect(locks.donos()).toEqual([nomeDoLockDaProva(CONTA, TENTATIVA)]); // um só dono
    expect(locks.naFila()).toEqual([nomeDoLockDaProva(CONTA, TENTATIVA)]); // e a segunda espera na fila
  });

  it('deve a segunda aba ASSUMIR sozinha quando a primeira libera (e saber que assumiu)', async () => {
    const locks = criarLocksFalsos();
    const primeira = criarPosseDaProva(locks, CONTA, TENTATIVA);
    const segunda = criarPosseDaProva(locks, CONTA, TENTATIVA);
    primeira.adquirir();
    await girar();
    segunda.adquirir();
    await girar();
    const avisos: string[] = [];
    segunda.ouvir(() => avisos.push(segunda.estado()));
    expect(primeira.assumiu()).toBe(false);

    primeira.liberar();
    await girar();

    expect(primeira.estado()).toBe('liberada');
    expect(segunda.estado()).toBe('dona');
    expect(segunda.assumiu()).toBe(true);
    expect(avisos).toEqual(['dona']);
    expect(locks.naFila()).toEqual([]);
  });

  it('deve TRÊS abas assumirem em ordem de chegada', async () => {
    const locks = criarLocksFalsos();
    const abas = [0, 1, 2].map(() => criarPosseDaProva(locks, CONTA, TENTATIVA));
    for (const aba of abas) {
      aba.adquirir();
      await girar();
    }
    expect(abas.map((a) => a.estado())).toEqual(['dona', 'outra', 'outra']);

    abas[0]?.liberar();
    await girar();
    expect(abas.map((a) => a.estado())).toEqual(['liberada', 'dona', 'outra']);

    abas[1]?.liberar();
    await girar();
    expect(abas.map((a) => a.estado())).toEqual(['liberada', 'liberada', 'dona']);
    abas[2]?.liberar();
    await girar();
    expect(locks.donos()).toEqual([]);
    expect(locks.naFila()).toEqual([]);
  });

  it('NÃO deve contas diferentes (ou tentativas diferentes) se bloquearem', async () => {
    const locks = criarLocksFalsos();
    const deA = criarPosseDaProva(locks, 'conta-a', TENTATIVA);
    const deB = criarPosseDaProva(locks, 'conta-b', TENTATIVA);
    const outraTentativa = criarPosseDaProva(locks, 'conta-a', 'tentativa-2');

    for (const posse of [deA, deB, outraTentativa]) posse.adquirir();
    await girar();

    expect([deA, deB, outraTentativa].map((p) => p.estado())).toEqual(['dona', 'dona', 'dona']);
  });

  it('deve liberar duas vezes ser inofensivo', async () => {
    const locks = criarLocksFalsos();
    const posse = criarPosseDaProva(locks, CONTA, TENTATIVA);
    posse.adquirir();
    await girar();

    posse.liberar();
    posse.liberar();
    await girar();

    expect(posse.estado()).toBe('liberada');
    expect(locks.donos()).toEqual([]);
  });

  it('deve LIBERAR cancelar o pedido da fila: nenhum lock fica preso depois de a aba sair', async () => {
    const locks = criarLocksFalsos();
    const primeira = criarPosseDaProva(locks, CONTA, TENTATIVA);
    const segunda = criarPosseDaProva(locks, CONTA, TENTATIVA);
    primeira.adquirir();
    await girar();
    segunda.adquirir();
    await girar();
    expect(locks.naFila()).toHaveLength(1);

    segunda.liberar(); // a segunda aba SAI enquanto esperava
    await girar();
    expect(locks.naFila()).toEqual([]); // o pedido da fila foi cancelado
    primeira.liberar();
    await girar();

    expect(locks.donos()).toEqual([]); // ninguém herdou o lock de uma aba que já saiu
    expect(segunda.estado()).toBe('liberada');
  });

  it('deve soltar o lock concedido DEPOIS de liberar (a aba saiu antes de a resposta do primeiro pedido chegar)', async () => {
    const locks = criarLocksFalsos();
    const posse = criarPosseDaProva(locks, CONTA, TENTATIVA);

    posse.adquirir();
    posse.liberar(); // antes de o gerenciador responder
    await girar();

    expect(locks.donos()).toEqual([]);
    expect(locks.naFila()).toEqual([]);
    expect(posse.estado()).toBe('liberada');
  });

  it('deve poder adquirir de novo depois de liberar (StrictMode: montar, desmontar, montar) sem vazar nem duplicar', async () => {
    const locks = criarLocksFalsos();
    const posse = criarPosseDaProva(locks, CONTA, TENTATIVA);

    posse.adquirir();
    posse.liberar();
    posse.adquirir();
    await girar();
    expect(posse.estado()).toBe('dona');
    expect(locks.donos()).toEqual([nomeDoLockDaProva(CONTA, TENTATIVA)]);
    expect(locks.historico().length).toBeLessThanOrEqual(2);

    posse.adquirir(); // chamada repetida na mesma disputa: nada acontece
    await girar();
    expect(locks.naFila()).toEqual([]);
    posse.liberar();
    await girar();

    expect(locks.donos()).toEqual([]);
    expect(locks.naFila()).toEqual([]);
  });
});

describe('posse da prova SEM Web Locks', () => {
  it('deve ser dona na hora, sem proteção e sem pedir nada', () => {
    const posse = criarPosseDaProva(undefined, CONTA, TENTATIVA);

    posse.adquirir();

    expect(posse.estado()).toBe('dona');
    expect(posse.assumiu()).toBe(false);
    posse.liberar();
    expect(posse.estado()).toBe('liberada');
  });

  it('deve duas abas serem donas (sem proteção: a segurança é do servidor)', () => {
    const a = criarPosseDaProva(undefined, CONTA, TENTATIVA);
    const b = criarPosseDaProva(undefined, CONTA, TENTATIVA);

    a.adquirir();
    b.adquirir();

    expect([a.estado(), b.estado()]).toEqual(['dona', 'dona']);
  });

  it('deve seguir como dona se o navegador recusar o pedido do lock', async () => {
    const recusando = {
      request: () => Promise.reject(new DOMException('contexto inseguro', 'SecurityError')),
    } as unknown as Parameters<typeof criarPosseDaProva>[0];
    const posse = criarPosseDaProva(recusando, CONTA, TENTATIVA);

    posse.adquirir();
    await girar();

    expect(posse.estado()).toBe('dona');
  });
});
