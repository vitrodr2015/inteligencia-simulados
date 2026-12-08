import { HttpResponse } from 'msw';
import { criarCliente } from '../api/cliente';
import { criarArmazenamentoDaFila, type ArmazenamentoDaFila } from '../fila/armazenamentoDaFila';
import type { TemposDaFila } from '../fila/persistenciaDaFila';
import { abrirBanco, criarArmazenamento } from '../sessao/armazenamento';
import { criarBloqueio, type Gerenciador } from '../sessao/bloqueio';
import { criarCanal } from '../sessao/canal';
import type { RelogioDoServidor } from '../relogio/relogioDoServidor';
import { criarGerente } from '../sessao/gerente';

/** Todos os dados destes testes são FICTÍCIOS: nada aqui se parece com token, e-mail ou senha reais. */
export const ORIGEM = window.location.origin;
export const url = (caminho: string) => `${ORIGEM}${caminho}`;

export const TOKEN_DE_ACESSO = (n: number) => `access-ficticio-${n}`;
export const TOKEN_DE_REFRESH = (n: number) => `refresh-ficticio-${n}`;
export const SENHA_FICTICIA = 'senha-ficticia-1234';
export const EMAIL_FICTICIO = 'aluno.ficticio@exemplo.invalid';

export function parDeTokens(n: number) {
  return {
    accessToken: TOKEN_DE_ACESSO(n),
    refreshToken: TOKEN_DE_REFRESH(n),
    expiresIn: 900,
    tokenType: 'Bearer',
  };
}

export const USUARIO_FICTICIO = {
  id: '11111111-1111-4111-8111-111111111111',
  nome: 'Aluna Fictícia',
  email: EMAIL_FICTICIO,
  dataNascimento: '2008-05-10',
  papel: 'STUDENT' as const,
  menor: true,
  criadoEm: '2026-12-03T12:00:00.000Z',
};

export function erroDaApi(
  status: number,
  codigo: string,
  extras: { campos?: { campo: string; mensagem: string }[]; retryAfter?: number } = {},
) {
  return HttpResponse.json(
    {
      dataHora: '2026-12-03T12:00:00Z',
      status,
      erro: 'Erro',
      codigo,
      mensagem: 'mensagem do servidor que a tela nunca mostra',
      ...(extras.campos ? { campos: extras.campos } : {}),
    },
    {
      status,
      headers: extras.retryAfter === undefined ? {} : { 'Retry-After': String(extras.retryAfter) },
    },
  );
}

/** Um LockManager de mentira: exclusão mútua por nome, compartilhada entre quantas "abas" o teste criar. */
export function criarGerenciadorDeMentira(): Gerenciador & { pedidos: string[] } {
  const filas = new Map<string, Promise<unknown>>();
  const pedidos: string[] = [];
  const gerenciador = {
    pedidos,
    request(nome: string, ...resto: unknown[]) {
      pedidos.push(nome);
      const tarefa = resto[resto.length - 1] as (lock: null) => unknown;
      const anterior = filas.get(nome) ?? Promise.resolve();
      const execucao = anterior.then(() => tarefa(null));
      filas.set(
        nome,
        execucao.catch(() => undefined),
      );
      return execucao;
    },
  };
  return gerenciador as unknown as Gerenciador & { pedidos: string[] };
}

export const relogio = { agora: 1_700_000_000_000 };

let contador = 0;
const abertos: Array<{ fechar: () => void }> = [];

/** Uma "aba": cliente, armazenamento (o IndexedDB é o mesmo entre as abas do teste), bloqueio e canal. */
export function criarAba(
  opcoes: {
    gerenciador?: Gerenciador;
    canal?: string;
    banco?: string;
    /** O relógio do servidor da aba (os testes do 0:00 injetam um com o relógio local controlado). */
    relogio?: RelogioDoServidor;
    /** O armazenamento da fila (os testes da 5a trocam por um que falha, trava ou espia). */
    armazenamentoDaFila?: ArmazenamentoDaFila;
    temposDaFila?: TemposDaFila;
    /** Os locks da UMA aba por prova (5b). Padrão: nenhum (sem proteção, como no jsdom). */
    gerenciadorDeProva?: Gerenciador;
  } = {},
) {
  const api = criarCliente();
  const banco = abrirBanco(opcoes.banco);
  const armazenamento = criarArmazenamento(opcoes.banco, banco);
  const armazenamentoDaFila = opcoes.armazenamentoDaFila ?? criarArmazenamentoDaFila(banco);
  const gerente = criarGerente({
    api,
    armazenamento,
    armazenamentoDaFila,
    // Nos testes de tela o lote sai sem temporizador (o relógio falso não o seguraria); os testes da fila usam os tempos reais.
    temposDaFila: opcoes.temposDaFila ?? { atrasoDoLoteMs: 0, limiteDaGravacaoMs: 1000 },
    ...(opcoes.gerenciadorDeProva ? { gerenciadorDeProva: opcoes.gerenciadorDeProva } : {}),
    bloqueio: criarBloqueio(opcoes.gerenciador),
    canal: criarCanal(opcoes.canal ?? `canal-de-teste-${++contador}`),
    agora: () => relogio.agora,
    ...(opcoes.relogio ? { relogio: opcoes.relogio } : {}),
  });
  api.use(gerente.middleware);
  abertos.push({
    fechar: () => {
      gerente.fechar();
      void armazenamento.fechar();
    },
  });
  return { api, armazenamento, armazenamentoDaFila, banco, gerente };
}

export function fecharAbas() {
  for (const aberto of abertos.splice(0)) aberto.fechar();
  relogio.agora = 1_700_000_000_000;
}

/**
 * Um LockManager de mentira FIEL ao que a posse da prova usa (5b): exclusão por nome, fila em ordem de chegada, `ifAvailable`
 * (devolve null ao callback se o lock está ocupado ou há quem espere) e `signal` (cancela um pedido ainda na fila com AbortError).
 * `donos()` e `naFila()` deixam os testes conferirem que não sobra lock nem pedido preso.
 */
export function criarLocksFalsos() {
  interface Espera {
    conceder: () => void;
  }
  const donos = new Set<string>();
  const filas = new Map<string, Espera[]>();
  const historico: string[] = [];

  const ocupado = (nome: string) => donos.has(nome) || (filas.get(nome)?.length ?? 0) > 0;

  function executar(nome: string, callback: (lock: unknown) => unknown): Promise<unknown> {
    donos.add(nome);
    historico.push(nome);
    return Promise.resolve()
      .then(() => callback({ name: nome, mode: 'exclusive' }))
      .finally(() => {
        donos.delete(nome);
        filas.get(nome)?.shift()?.conceder();
      });
  }

  const gerenciador = {
    request(nome: string, a: unknown, b?: unknown): Promise<unknown> {
      const opcoes = (typeof a === 'function' ? {} : a) as {
        ifAvailable?: boolean;
        signal?: AbortSignal;
      };
      const callback = (typeof a === 'function' ? a : b) as (lock: unknown) => unknown;
      if (opcoes.ifAvailable === true) {
        return ocupado(nome)
          ? Promise.resolve().then(() => callback(null))
          : executar(nome, callback);
      }
      if (opcoes.signal?.aborted === true) {
        return Promise.reject(new DOMException('pedido cancelado', 'AbortError'));
      }
      if (!ocupado(nome)) return executar(nome, callback);
      return new Promise((resolver, rejeitar) => {
        const espera: Espera = {
          conceder: () => void executar(nome, callback).then(resolver, rejeitar),
        };
        const fila = filas.get(nome) ?? [];
        fila.push(espera);
        filas.set(nome, fila);
        opcoes.signal?.addEventListener(
          'abort',
          () => {
            const atual = filas.get(nome) ?? [];
            const posicao = atual.indexOf(espera);
            if (posicao < 0) return; // já foi concedido: cancelar não solta um lock que já se tem
            atual.splice(posicao, 1);
            rejeitar(new DOMException('pedido cancelado', 'AbortError'));
          },
          { once: true },
        );
      });
    },
    /** Os nomes com lock concedido agora. */
    donos: () => [...donos].sort(),
    /** Os pedidos ainda na fila (um nome por pedido). */
    naFila: () => [...filas].flatMap(([nome, fila]) => fila.map(() => nome)).sort(),
    /** A ordem em que os locks foram concedidos. */
    historico: () => [...historico],
  };
  return gerenciador as unknown as Gerenciador & {
    donos(): string[];
    naFila(): string[];
    historico(): string[];
  };
}
