import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ESPERA_DO_BLOQUEIO_MS,
  criarArmazenamentoDaFila,
  criarArmazenamentoDaFilaEmMemoria,
  type ArmazenamentoDaFila,
  type RegistroDaFila,
  type RegistroDeMarcas,
} from '../fila/armazenamentoDaFila';
import { criarFilaPersistente } from '../fila/filaPersistente';
import {
  abrirBanco,
  criarArmazenamento,
  NOME_DO_BANCO,
  VERSAO_DO_BANCO,
} from '../sessao/armazenamento';
import { TOKEN_DE_REFRESH } from './ajudas';

// O armazenamento da fila e das marcas (fatia 5a, D268), o upgrade v1 para v2 e o banco bloqueado. Dados FICTÍCIOS.

const CONTA = 'conta-a';
const TENTATIVA = 'tentativa-1';
const AGORA = 1_000_000;

const registro = (
  questaoId: string,
  alternativa: string | null,
  sequencia = 1,
  extra: Partial<RegistroDaFila> = {},
): RegistroDaFila => ({
  contaId: CONTA,
  tentativaId: TENTATIVA,
  questaoId,
  alternativa,
  sequencia,
  estado: 'pendente',
  atualizadoEm: AGORA,
  validaAte: AGORA + 600_000,
  ...extra,
});
const marcas = (...questaoIds: string[]): RegistroDeMarcas => ({
  contaId: CONTA,
  tentativaId: TENTATIVA,
  questaoIds,
  atualizadoEm: AGORA,
  validaAte: AGORA + 600_000,
});

async function abrirCru() {
  return openDB(NOME_DO_BANCO);
}

describe.each([
  ['IndexedDB', () => criarArmazenamentoDaFila(abrirBanco())],
  ['memória', () => criarArmazenamentoDaFilaEmMemoria()],
] as const)('armazenamento da fila (%s)', (_nome, criar) => {
  let arm: ArmazenamentoDaFila;
  beforeEach(() => {
    arm = criar();
  });

  it('deve gravar e ler SÓ o prefixo da conta e da tentativa pedidas', async () => {
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A') },
      { tipo: 'gravar', registro: registro('q2', null) },
      { tipo: 'gravar', registro: registro('q1', 'B', 1, { tentativaId: 'tentativa-2' }) },
      { tipo: 'gravar', registro: registro('q1', 'C', 1, { contaId: 'conta-b' }) },
    ]);

    const carga = await arm.carregar(CONTA, TENTATIVA, AGORA);

    expect(carga.pendentes.map((r) => [r.questaoId, r.alternativa]).sort()).toEqual([
      ['q1', 'A'],
      ['q2', null],
    ]);
  });

  it('deve manter UM registro por questão (a última escolha vence) e comparar a sequência ao apagar', async () => {
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A', 1) },
      { tipo: 'gravar', registro: registro('q1', 'B', 2) },
    ]);
    expect((await arm.carregar(CONTA, TENTATIVA, AGORA)).pendentes).toEqual([
      registro('q1', 'B', 2),
    ]);

    // a confirmação VELHA (sequência 1) não apaga a escolha nova
    await arm.gravarLote([
      {
        tipo: 'apagarSeIgual',
        contaId: CONTA,
        tentativaId: TENTATIVA,
        questaoId: 'q1',
        sequencia: 1,
      },
    ]);
    expect((await arm.carregar(CONTA, TENTATIVA, AGORA)).pendentes).toHaveLength(1);

    await arm.gravarLote([
      {
        tipo: 'apagarSeIgual',
        contaId: CONTA,
        tentativaId: TENTATIVA,
        questaoId: 'q1',
        sequencia: 2,
      },
    ]);
    expect((await arm.carregar(CONTA, TENTATIVA, AGORA)).pendentes).toEqual([]);
  });

  it('deve guardar as marcas em objeto SEPARADO: uma marca nunca cria resposta pendente', async () => {
    await arm.gravarLote([{ tipo: 'gravarMarcas', registro: marcas('q1', 'q3') }]);

    const carga = await arm.carregar(CONTA, TENTATIVA, AGORA);

    expect(carga.marcas).toEqual(['q1', 'q3']);
    expect(carga.pendentes).toEqual([]);
    await arm.gravarLote([{ tipo: 'apagarMarcas', contaId: CONTA, tentativaId: TENTATIVA }]);
    expect((await arm.carregar(CONTA, TENTATIVA, AGORA)).marcas).toEqual([]);
  });

  it('deve descartar a tentativa (registros e marcas) sem mexer nas outras', async () => {
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A') },
      { tipo: 'gravar', registro: registro('q2', 'B') },
      { tipo: 'gravar', registro: registro('q1', 'C', 1, { tentativaId: 'tentativa-2' }) },
      { tipo: 'gravarMarcas', registro: marcas('q1') },
    ]);

    expect(await arm.descartarTentativa(CONTA, TENTATIVA)).toBe(2);

    const carga = await arm.carregar(CONTA, TENTATIVA, AGORA);
    expect(carga).toEqual({ pendentes: [], naoContadas: [], marcas: [] });
    expect((await arm.carregar(CONTA, 'tentativa-2', AGORA)).pendentes).toHaveLength(1);
  });

  it('deve apagar o que venceu (de qualquer conta) e nunca devolvê-lo', async () => {
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A', 1, { validaAte: AGORA - 1 }) },
      { tipo: 'gravar', registro: registro('q2', 'B', 1, { validaAte: AGORA }) },
      {
        tipo: 'gravar',
        registro: registro('q9', 'C', 1, { contaId: 'conta-b', validaAte: AGORA - 5 }),
      },
      { tipo: 'gravarMarcas', registro: { ...marcas('q1'), validaAte: AGORA - 1 } },
    ]);

    const carga = await arm.carregar(CONTA, TENTATIVA, AGORA);

    expect(carga.pendentes.map((r) => r.questaoId)).toEqual(['q2']); // validaAte == agora ainda vale
    expect(carga.marcas).toEqual([]);
  });
});

describe('validação na leitura (IndexedDB)', () => {
  it('deve descartar E apagar registro estragado, de chave trocada ou de letra inválida, e devolver só o que vale', async () => {
    const arm = criarArmazenamentoDaFila(abrirBanco());
    await arm.carregar(CONTA, TENTATIVA, AGORA); // cria o banco
    const cru = await abrirCru();
    const chave = (q: string) => `${CONTA}:${TENTATIVA}:${q}`;
    await cru.put('fila', registro('q1', 'A'), chave('q1')); // válido
    await cru.put('fila', registro('q2', 'Z'), chave('q2')); // letra fora de A a E
    await cru.put('fila', registro('q3', 'a'), chave('q3')); // minúscula
    await cru.put('fila', { ...registro('q4', 'B'), sequencia: 0 }, chave('q4')); // sequência inválida
    await cru.put('fila', { ...registro('q5', 'B'), estado: 'enviando' }, chave('q5')); // estado desconhecido
    await cru.put('fila', 'um texto qualquer', chave('q6')); // tipo errado
    await cru.put('fila', registro('q7', 'C'), chave('q8')); // chave que não bate com o conteúdo
    await cru.put('fila', { ...registro('q9', 'C'), contaId: 'a:b' }, chave('q9')); // id com separador
    await cru.put('fila', { ...registro('q10', 'D'), validaAte: 'amanha' }, chave('q10'));
    await cru.put(
      'marcas',
      { contaId: CONTA, tentativaId: TENTATIVA, questaoIds: [1, 2] },
      `${CONTA}:${TENTATIVA}`,
    );
    cru.close();

    const carga = await arm.carregar(CONTA, TENTATIVA, AGORA);

    expect(carga.pendentes.map((r) => r.questaoId)).toEqual(['q1']);
    expect(carga.marcas).toEqual([]);
    const depois = await abrirCru();
    expect(await depois.getAllKeys('fila')).toEqual([chave('q1')]); // o resto foi APAGADO
    expect(await depois.count('marcas')).toBe(0);
    depois.close();
  });

  it('deve ignorar registros "naoContada" (a 5c cuida deles) sem apagá-los', async () => {
    const arm = criarArmazenamentoDaFila(abrirBanco());
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A', 1, { estado: 'naoContada' }) },
    ]);

    expect((await arm.carregar(CONTA, TENTATIVA, AGORA)).pendentes).toEqual([]);
    const cru = await abrirCru();
    expect(await cru.count('fila')).toBe(1);
    cru.close();
  });

  it('deve guardar SÓ ids públicos, letras, sequência e carimbos: nada de token, e-mail, nome, gabarito ou tempoGastoMs', async () => {
    const arm = criarArmazenamentoDaFila(abrirBanco());
    await arm.gravarLote([
      { tipo: 'gravar', registro: registro('q1', 'A') },
      { tipo: 'gravar', registro: registro('q2', null, 3) },
      { tipo: 'gravarMarcas', registro: marcas('q1') },
    ]);
    const cru = await abrirCru();
    const tudo = JSON.stringify({
      fila: await cru.getAll('fila'),
      marcas: await cru.getAll('marcas'),
      chaves: [...(await cru.getAllKeys('fila')), ...(await cru.getAllKeys('marcas'))],
    });
    const camposDaFila = Object.keys((await cru.getAll('fila'))[0] as object).sort();
    cru.close();

    expect(camposDaFila).toEqual(
      [
        'alternativa',
        'atualizadoEm',
        'contaId',
        'estado',
        'questaoId',
        'sequencia',
        'tentativaId',
        'validaAte',
      ].sort(),
    );
    expect(tudo).not.toMatch(
      /token|e-?mail|@|senha|nome|gabarito|explicacao|enunciado|correta|tempoGastoMs/i,
    );
  });
});

describe('upgrade v1 para v2 do banco', () => {
  it('deve preservar a sessão byte a byte, criar `fila` e `marcas` vazios e não refazer nada ao abrir de novo', async () => {
    // um banco v1 CRU (como o da fatia 2): só o objeto da sessão, com um registro com conta e outro estragado em outra chave
    const v1 = await openDB(NOME_DO_BANCO, 1, {
      upgrade: (db) => void db.createObjectStore('sessao'),
    });
    const sessao = { refreshToken: TOKEN_DE_REFRESH(9), atualizandoDesde: 123, contaId: 'conta-a' };
    await v1.put('sessao', sessao, 'atual');
    v1.close();

    const arm = criarArmazenamento();
    expect(await arm.lerSessao()).toEqual(sessao);
    await arm.fechar();

    const v2 = await abrirCru();
    expect(v2.version).toBe(2);
    expect(VERSAO_DO_BANCO).toBe(2);
    expect([...v2.objectStoreNames].sort()).toEqual(['fila', 'marcas', 'sessao']);
    expect(await v2.get('sessao', 'atual')).toEqual(sessao);
    expect(await v2.count('fila')).toBe(0);
    expect(await v2.count('marcas')).toBe(0);
    await v2.put('fila', registro('q1', 'A'), `${CONTA}:${TENTATIVA}:q1`);
    v2.close();

    // abrir de novo não refaz o upgrade: o que já estava continua
    const arm2 = criarArmazenamento();
    expect(await arm2.lerSessao()).toEqual(sessao);
    await arm2.fechar();
    const de_novo = await abrirCru();
    expect(await de_novo.count('fila')).toBe(1);
    de_novo.close();
  });

  it('deve continuar apagando uma sessão estragada como antes', async () => {
    const v1 = await openDB(NOME_DO_BANCO, 1, {
      upgrade: (db) => void db.createObjectStore('sessao'),
    });
    await v1.put('sessao', { refreshToken: '', atualizandoDesde: null }, 'atual');
    v1.close();

    const arm = criarArmazenamento();

    expect(await arm.lerSessao()).toBeNull();
    const v2 = await abrirCru();
    expect(await v2.count('sessao')).toBe(0);
    v2.close();
    await arm.fechar();
  });
});

/** Gira o `setImmediate` REAL (o fake-indexeddb anda por ele) sem mover os temporizadores falsos. */
async function girar(rodadas = 30) {
  for (let n = 0; n < rodadas; n++) await new Promise<void>((resolver) => setImmediate(resolver));
}

describe('banco bloqueado por outra aba (upgrade)', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  /** Uma aba ANTIGA (v1) que ignora o `versionchange` e não solta o banco. */
  async function abaAntigaQueNaoSolta() {
    const v1 = await openDB(NOME_DO_BANCO, 1, {
      upgrade: (db) => void db.createObjectStore('sessao'),
    });
    await v1.put('sessao', { refreshToken: TOKEN_DE_REFRESH(1), atualizandoDesde: null }, 'atual');
    return v1;
  }

  it('deve esperar 5 s com o pedido para fechar as outras abas e cair para a memória com o aviso, SEM apagar o banco', async () => {
    expect(ESPERA_DO_BLOQUEIO_MS).toBe(5000);
    const antiga = await abaAntigaQueNaoSolta();
    const fila = criarFilaPersistente({
      contaId: CONTA,
      tentativaId: TENTATIVA,
      contaAtual: () => CONTA,
      enviar: () => Promise.resolve({}),
      armazenamento: criarArmazenamentoDaFila(abrirBanco()),
      prazoEm: () => AGORA + 60_000,
      agora: () => AGORA,
    });

    const carga = fila.carregarDoDisco();
    await girar();
    expect(fila.estadoDoDisco()).toEqual({ carga: 'carregando', bloqueada: true, falhou: false });
    await vi.advanceTimersByTimeAsync(4000);
    expect(fila.estadoDoDisco().carga).toBe('carregando'); // ainda esperando
    await vi.advanceTimersByTimeAsync(1100);
    await carga;

    expect(fila.estadoDoDisco()).toEqual({ carga: 'pronta', bloqueada: false, falhou: true });
    // o banco NUNCA é apagado para destravar: a sessão da aba antiga segue lá
    expect(await antiga.get('sessao', 'atual')).toEqual({
      refreshToken: TOKEN_DE_REFRESH(1),
      atualizandoDesde: null,
    });
    antiga.close();
  });

  it('deve avisar o pedido SÓ enquanto espera e seguir normalmente se a outra aba soltar a tempo', async () => {
    const antiga = await abaAntigaQueNaoSolta();
    const fila = criarFilaPersistente({
      contaId: CONTA,
      tentativaId: TENTATIVA,
      contaAtual: () => CONTA,
      enviar: () => Promise.resolve({}),
      armazenamento: criarArmazenamentoDaFila(abrirBanco()),
      prazoEm: () => AGORA + 60_000,
      agora: () => AGORA,
    });

    const carga = fila.carregarDoDisco();
    await girar();
    expect(fila.estadoDoDisco().bloqueada).toBe(true);
    antiga.close(); // a outra aba fechou
    await girar();
    await carga;

    expect(fila.estadoDoDisco()).toEqual({ carga: 'pronta', bloqueada: false, falhou: false });
  });
});
