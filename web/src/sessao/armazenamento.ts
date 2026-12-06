import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

// O refresh token vive SÓ aqui (IndexedDB), nunca no armazenamento simples do navegador nem em cookie (CLAUDE.md, regra 1, e D239).
// Um banco único e versionado, com um objeto (store) por assunto: a sessão é a "sessao"; a fila offline da fatia 5 terá o
// seu próprio objeto e NUNCA mexe neste.

export const NOME_DO_BANCO = 'simulados-etec';
/** Sobe a cada objeto novo; o upgrade abaixo cria só o que falta e nunca apaga o que já existe. */
export const VERSAO_DO_BANCO = 1;
const CHAVE_DA_SESSAO = 'atual';

/**
 * O que fica guardado da sessão. `atualizandoDesde` é o relógio local (ms) do PRIMEIRO envio de um refresh ainda sem resposta
 * conhecida (D241); null quando não há refresh em andamento.
 */
export interface SessaoGravada {
  readonly refreshToken: string;
  readonly atualizandoDesde: number | null;
}

interface EsquemaDoBanco extends DBSchema {
  sessao: { key: string; value: SessaoGravada };
}

/** Upgrade versionado: cada versão cria só o objeto que é dela. */
export function atualizarEsquema(db: IDBPDatabase<EsquemaDoBanco>, versaoAntiga: number): void {
  if (versaoAntiga < 1) db.createObjectStore('sessao');
  // Fatia 5 (fila offline): if (versaoAntiga < 2) db.createObjectStore('fila', { autoIncrement: true });
}

export interface Armazenamento {
  lerSessao(): Promise<SessaoGravada | null>;
  gravarSessao(sessao: SessaoGravada): Promise<void>;
  apagarSessao(): Promise<void>;
  fechar(): Promise<void>;
}

function ehSessaoValida(valor: unknown): valor is SessaoGravada {
  if (typeof valor !== 'object' || valor === null) return false;
  const { refreshToken, atualizandoDesde } = valor as Record<string, unknown>;
  return (
    typeof refreshToken === 'string' &&
    refreshToken !== '' &&
    (atualizandoDesde === null || typeof atualizandoDesde === 'number')
  );
}

/** Abre o banco na primeira vez que alguém precisa dele e reaproveita a conexão. */
export function criarArmazenamento(nome: string = NOME_DO_BANCO): Armazenamento {
  let banco: Promise<IDBPDatabase<EsquemaDoBanco>> | null = null;

  function abrir() {
    banco ??= openDB<EsquemaDoBanco>(nome, VERSAO_DO_BANCO, {
      upgrade: (db, versaoAntiga) => atualizarEsquema(db, versaoAntiga),
      // Outra aba pediu uma versão nova do banco: solta a conexão para não travar o upgrade dela.
      blocking: () => void fechar(),
      terminated: () => {
        banco = null;
      },
    });
    return banco;
  }

  async function fechar() {
    if (banco === null) return;
    const aberto = await banco;
    banco = null;
    aberto.close();
  }

  return {
    async lerSessao() {
      const db = await abrir();
      const valor: unknown = await db.get('sessao', CHAVE_DA_SESSAO);
      if (valor === undefined) return null;
      if (ehSessaoValida(valor)) return valor;
      // Registro estragado: não serve para nada e é apagado em vez de reaproveitado.
      await db.delete('sessao', CHAVE_DA_SESSAO);
      return null;
    },
    async gravarSessao(sessao) {
      const db = await abrir();
      await db.put('sessao', sessao, CHAVE_DA_SESSAO);
    },
    async apagarSessao() {
      const db = await abrir();
      await db.delete('sessao', CHAVE_DA_SESSAO);
    },
    fechar,
  };
}
