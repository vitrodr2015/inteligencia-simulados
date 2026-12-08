import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import {
  atualizarEsquema,
  criarArmazenamento,
  NOME_DO_BANCO,
  VERSAO_DO_BANCO,
} from '../sessao/armazenamento';
import { TOKEN_DE_REFRESH } from './ajudas';

describe('armazenamento da sessão (IndexedDB)', () => {
  it('deve gravar, ler e apagar a sessão', async () => {
    const arm = criarArmazenamento();
    expect(await arm.lerSessao()).toBeNull();

    await arm.gravarSessao({ refreshToken: TOKEN_DE_REFRESH(1), atualizandoDesde: null });
    expect(await arm.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(1),
      atualizandoDesde: null,
    });

    await arm.apagarSessao();
    expect(await arm.lerSessao()).toBeNull();
    await arm.fechar();
  });

  it('deve guardar o marcador atualizandoDesde junto do refresh e trocá-lo ao regravar', async () => {
    const arm = criarArmazenamento();
    await arm.gravarSessao({ refreshToken: TOKEN_DE_REFRESH(1), atualizandoDesde: 123 });
    expect((await arm.lerSessao())?.atualizandoDesde).toBe(123);

    await arm.gravarSessao({ refreshToken: TOKEN_DE_REFRESH(2), atualizandoDesde: null });
    expect(await arm.lerSessao()).toEqual({
      refreshToken: TOKEN_DE_REFRESH(2),
      atualizandoDesde: null,
    });
    await arm.fechar();
  });

  it('deve compartilhar a sessão entre duas conexões ao mesmo banco (duas abas)', async () => {
    const aba1 = criarArmazenamento();
    const aba2 = criarArmazenamento();
    await aba1.gravarSessao({ refreshToken: TOKEN_DE_REFRESH(7), atualizandoDesde: null });

    expect((await aba2.lerSessao())?.refreshToken).toBe(TOKEN_DE_REFRESH(7));
    await aba1.fechar();
    await aba2.fechar();
  });

  it('deve criar um banco único e versionado com o objeto separado da sessão', async () => {
    const arm = criarArmazenamento();
    await arm.lerSessao();
    await arm.fechar();

    const banco = await openDB(NOME_DO_BANCO);
    expect(banco.version).toBe(VERSAO_DO_BANCO);
    // TROCADO NA 5a (D268): a v2 acrescenta os objetos `fila` e `marcas` e mantém o `sessao`; o upgrade só cria.
    expect([...banco.objectStoreNames].sort()).toEqual(['fila', 'marcas', 'sessao']);
    banco.close();
  });

  it('deve manter a sessão quando o banco sobe de versão (o upgrade só acrescenta)', async () => {
    const arm = criarArmazenamento();
    await arm.gravarSessao({ refreshToken: TOKEN_DE_REFRESH(3), atualizandoDesde: null });
    await arm.fechar();

    const novo = await openDB(NOME_DO_BANCO, VERSAO_DO_BANCO + 1, {
      upgrade: (db, antiga) => {
        atualizarEsquema(db as never, antiga);
        db.createObjectStore('fila-de-teste');
      },
    });
    expect([...novo.objectStoreNames].sort()).toEqual([
      'fila',
      'fila-de-teste',
      'marcas',
      'sessao',
    ]);
    expect(await novo.get('sessao', 'atual')).toEqual({
      refreshToken: TOKEN_DE_REFRESH(3),
      atualizandoDesde: null,
    });
    novo.close();
  });

  it('deve ler um registro ANTIGO (sem id de conta) como conta desconhecida, sem mudar o banco', async () => {
    const arm = criarArmazenamento();
    await arm.lerSessao();
    const banco = await openDB(NOME_DO_BANCO);
    await banco.put(
      'sessao',
      { refreshToken: TOKEN_DE_REFRESH(5), atualizandoDesde: null },
      'atual',
    );
    expect(banco.version).toBe(VERSAO_DO_BANCO);
    banco.close();

    const sessao = await arm.lerSessao();
    expect(sessao).toEqual({ refreshToken: TOKEN_DE_REFRESH(5), atualizandoDesde: null });
    expect(sessao?.contaId).toBeUndefined();
    await arm.fechar();
  });

  it('deve guardar o id da conta e descartar um registro com id inválido', async () => {
    const arm = criarArmazenamento();
    await arm.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(1),
      atualizandoDesde: null,
      contaId: 'conta-ficticia',
    });
    expect((await arm.lerSessao())?.contaId).toBe('conta-ficticia');

    const banco = await openDB(NOME_DO_BANCO);
    await banco.put(
      'sessao',
      { refreshToken: TOKEN_DE_REFRESH(1), atualizandoDesde: null, contaId: 7 },
      'atual',
    );
    banco.close();
    expect(await arm.lerSessao()).toBeNull();
    await arm.fechar();
  });

  it('deve apagar a sessão só quando ela é da conta pedida (ou quando um dos lados não tem conta)', async () => {
    const arm = criarArmazenamento();
    const gravar = (contaId?: string) =>
      arm.gravarSessao({
        refreshToken: TOKEN_DE_REFRESH(1),
        atualizandoDesde: null,
        ...(contaId ? { contaId } : {}),
      });

    await gravar('conta-b');
    expect(await arm.apagarSessaoDaConta('conta-a')).toBe(false);
    expect((await arm.lerSessao())?.contaId).toBe('conta-b'); // é do outro aluno: fica

    expect(await arm.apagarSessaoDaConta('conta-b')).toBe(true);
    expect(await arm.lerSessao()).toBeNull();

    await gravar('conta-b');
    expect(await arm.apagarSessaoDaConta(null)).toBe(true); // esta aba não sabe a conta
    expect(await arm.lerSessao()).toBeNull();

    await gravar(); // registro antigo, conta desconhecida
    expect(await arm.apagarSessaoDaConta('conta-a')).toBe(true);
    expect(await arm.lerSessao()).toBeNull();
    expect(await arm.apagarSessaoDaConta('conta-a')).toBe(true); // nada a apagar
    await arm.fechar();
  });

  it('deve descartar e apagar um registro estragado em vez de usá-lo', async () => {
    const arm = criarArmazenamento();
    await arm.lerSessao();
    const banco = await openDB(NOME_DO_BANCO);
    await banco.put('sessao', { refreshToken: 42 }, 'atual');
    banco.close();

    expect(await arm.lerSessao()).toBeNull();
    expect(await arm.lerSessao()).toBeNull();
    await arm.fechar();
  });
});
