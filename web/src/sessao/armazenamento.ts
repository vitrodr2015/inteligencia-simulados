import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

// O refresh token vive SÓ aqui (IndexedDB), nunca no armazenamento simples do navegador nem em cookie (CLAUDE.md, regra 1, e D239).
// Um banco único e versionado, com um objeto (store) por assunto: a sessão é a "sessao"; a fila de respostas (fatia 5) usa os
// seus próprios objetos (`fila` e `marcas`) e NUNCA mexe neste. A conexão é UMA por aba, aberta por `abrirBanco` e dividida entre
// o armazenamento da sessão e o da fila.

export const NOME_DO_BANCO = 'simulados-etec';
/** Sobe a cada objeto novo; o upgrade abaixo cria só o que falta e nunca apaga o que já existe. */
export const VERSAO_DO_BANCO = 2;
const CHAVE_DA_SESSAO = 'atual';

/**
 * O que fica guardado da sessão. `atualizandoDesde` é o relógio local (ms) do PRIMEIRO envio de um refresh ainda sem resposta
 * conhecida (D241); null quando não há refresh em andamento.
 */
export interface SessaoGravada {
  readonly refreshToken: string;
  readonly atualizandoDesde: number | null;
  /**
   * O id PÚBLICO da conta dona deste refresh (o `id` de GET /me; D245). Ausente = conta ainda DESCONHECIDA (sessão gravada antes
   * deste campo existir, ou entre o signin e o GET /me): nesse caso a conferência de troca de conta não se aplica. O campo é
   * opcional de propósito: nada muda na estrutura do banco, e o que já estava gravado continua valendo.
   */
  readonly contaId?: string;
}

/**
 * Uma resposta ainda NÃO confirmada pelo servidor (D268). Só ids públicos, a letra (ou null = em branco) e carimbos de tempo:
 * NUNCA token, e-mail, nome, gabarito, explicação, enunciado nem `tempoGastoMs`. A chave é `<contaId>:<tentativaId>:<questaoId>`.
 */
export interface RegistroDaFila {
  readonly contaId: string;
  readonly tentativaId: string;
  readonly questaoId: string;
  /** A letra A a E, ou null = deixada em branco. */
  readonly alternativa: string | null;
  /** Cresce a cada escolha desta questão: a última vence e um PUT velho nunca confirma uma escolha nova. */
  readonly sequencia: number;
  /** Na 5a só se grava `pendente`; `naoContada` já está previsto para a 5c. */
  readonly estado: 'pendente' | 'naoContada';
  readonly atualizadoEm: number;
  /** `prazoEm` + 10 min, em ms: depois disso o registro vale lixo e é apagado. */
  readonly validaAte: number;
}

/** As marcas de revisão de uma tentativa (store separado: uma marca nunca cria resposta pendente). Chave `<contaId>:<tentativaId>`. */
export interface RegistroDeMarcas {
  readonly contaId: string;
  readonly tentativaId: string;
  readonly questaoIds: readonly string[];
  readonly atualizadoEm: number;
  readonly validaAte: number;
}

export interface EsquemaDoBanco extends DBSchema {
  sessao: { key: string; value: SessaoGravada };
  fila: { key: string; value: RegistroDaFila };
  marcas: { key: string; value: RegistroDeMarcas };
}

/** Upgrade versionado: cada versão cria só o objeto que é dela. */
export function atualizarEsquema(db: IDBPDatabase<EsquemaDoBanco>, versaoAntiga: number): void {
  if (versaoAntiga < 1) db.createObjectStore('sessao');
  // v2 (fatia 5a): só CRIA os dois objetos novos; nunca apaga nem reescreve o que já existe (a sessão fica intacta).
  if (versaoAntiga < 2) {
    db.createObjectStore('fila');
    db.createObjectStore('marcas');
  }
}

/** A conexão com o banco da aba: aberta na primeira vez que alguém precisa e reaproveitada. */
export interface Banco {
  abrir(): Promise<IDBPDatabase<EsquemaDoBanco>>;
  fechar(): Promise<void>;
  /** Avisa quando o upgrade fica BLOQUEADO por outra conexão que não soltou o banco. Devolve a função que cancela. */
  aoBloquear(ouvinte: () => void): () => void;
}

export function abrirBanco(nome: string = NOME_DO_BANCO): Banco {
  let conexao: Promise<IDBPDatabase<EsquemaDoBanco>> | null = null;
  const ouvintes = new Set<() => void>();

  function abrir() {
    conexao ??= openDB<EsquemaDoBanco>(nome, VERSAO_DO_BANCO, {
      upgrade: (db, versaoAntiga) => atualizarEsquema(db, versaoAntiga),
      blocked: () => {
        for (const ouvinte of [...ouvintes]) ouvinte();
      },
      // Outra aba pediu uma versão nova do banco: solta a conexão para não travar o upgrade dela.
      blocking: () => void fechar(),
      terminated: () => {
        conexao = null;
      },
    }).catch((erro: unknown) => {
      conexao = null; // uma falha ao abrir não fica gravada: a próxima tentativa abre de novo
      throw erro;
    });
    return conexao;
  }

  async function fechar() {
    if (conexao === null) return;
    const aberta = conexao;
    conexao = null;
    try {
      (await aberta).close();
    } catch {
      // a abertura tinha falhado: nada a fechar
    }
  }

  return {
    abrir,
    fechar,
    aoBloquear(ouvinte) {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
  };
}

export interface Armazenamento {
  lerSessao(): Promise<SessaoGravada | null>;
  gravarSessao(sessao: SessaoGravada): Promise<void>;
  apagarSessao(): Promise<void>;
  /**
   * Apaga a sessão SÓ se ela for da conta dada (ou se ainda não houver conta conhecida de um dos lados), numa única transação.
   * Se o registro é de OUTRA conta (outro aluno entrou neste navegador), NÃO apaga: ele é dele (D245). Devolve se o registro
   * ficou livre (apagado ou já inexistente).
   */
  apagarSessaoDaConta(contaId: string | null): Promise<boolean>;
  fechar(): Promise<void>;
}

function ehSessaoValida(valor: unknown): valor is SessaoGravada {
  if (typeof valor !== 'object' || valor === null) return false;
  const { refreshToken, atualizandoDesde, contaId } = valor as Record<string, unknown>;
  return (
    typeof refreshToken === 'string' &&
    refreshToken !== '' &&
    (atualizandoDesde === null || typeof atualizandoDesde === 'number') &&
    (contaId === undefined || (typeof contaId === 'string' && contaId !== ''))
  );
}

/** O armazenamento da SESSÃO sobre a conexão da aba (`banco`; por padrão abre a sua própria). */
export function criarArmazenamento(
  nome: string = NOME_DO_BANCO,
  banco: Banco = abrirBanco(nome),
): Armazenamento {
  const abrir = () => banco.abrir();
  const fechar = () => banco.fechar();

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
    async apagarSessaoDaConta(contaId) {
      const db = await abrir();
      const tx = db.transaction('sessao', 'readwrite');
      const valor: unknown = await tx.store.get(CHAVE_DA_SESSAO);
      const dono = ehSessaoValida(valor) ? valor.contaId : undefined;
      const deOutraConta = contaId !== null && dono !== undefined && dono !== contaId;
      if (!deOutraConta) await tx.store.delete(CHAVE_DA_SESSAO);
      await tx.done;
      return !deOutraConta;
    },
    fechar,
  };
}
