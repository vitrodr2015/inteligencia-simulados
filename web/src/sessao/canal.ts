/**
 * Aviso entre as abas (BroadcastChannel, nativo; D243). O canal leva SÓ o tipo do evento: NUNCA token, e-mail nem nome.
 * - `encerrada`: o usuário saiu (logout) em outra aba;
 * - `perdida`: a sessão terminou (refresh recusado, regra dos ~20 s ou 401 repetido) em outra aba.
 */
export type TipoDeEvento = 'encerrada' | 'perdida';

export interface Canal {
  emitir(tipo: TipoDeEvento): void;
  ouvir(quandoChegar: (tipo: TipoDeEvento) => void): () => void;
  fechar(): void;
}

export const NOME_DO_CANAL = 'simulados-etec-sessao';

function ehTipo(valor: unknown): valor is TipoDeEvento {
  return valor === 'encerrada' || valor === 'perdida';
}

/** Sem BroadcastChannel no ambiente, o canal existe mas não faz nada (a aba só não avisa as outras). */
export function criarCanal(nome: string = NOME_DO_CANAL): Canal {
  if (typeof BroadcastChannel === 'undefined') {
    return { emitir: () => undefined, ouvir: () => () => undefined, fechar: () => undefined };
  }
  const canal = new BroadcastChannel(nome);
  return {
    emitir(tipo) {
      canal.postMessage({ tipo });
    },
    ouvir(quandoChegar) {
      const receptor = (evento: MessageEvent<unknown>) => {
        const dado = evento.data;
        const tipo =
          typeof dado === 'object' && dado !== null ? (dado as { tipo?: unknown }).tipo : undefined;
        // Mensagem de formato desconhecido é ignorada: o canal só entende os dois tipos.
        if (ehTipo(tipo)) quandoChegar(tipo);
      };
      canal.addEventListener('message', receptor);
      return () => canal.removeEventListener('message', receptor);
    },
    fechar: () => canal.close(),
  };
}
