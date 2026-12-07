/**
 * Aviso entre as abas (BroadcastChannel, nativo; D243 e D245). O canal leva SÓ o tipo do evento e, no "entrou", o id PÚBLICO da
 * conta: NUNCA token, e-mail nem nome.
 * - `encerrada`: o usuário saiu (logout) em outra aba;
 * - `perdida`: a sessão terminou (refresh recusado, regra dos ~20 s ou 401 repetido) em outra aba;
 * - `entrou`: alguém entrou (ou restaurou a sessão) em outra aba, com o id da conta; as abas de OUTRA conta perdem a sessão.
 */
export type EventoDoCanal =
  | { readonly tipo: 'encerrada' }
  | { readonly tipo: 'perdida' }
  | { readonly tipo: 'entrou'; readonly contaId: string };

export interface Canal {
  emitir(evento: EventoDoCanal): void;
  ouvir(quandoChegar: (evento: EventoDoCanal) => void): () => void;
  fechar(): void;
}

export const NOME_DO_CANAL = 'simulados-etec-sessao';

/** Só entende os formatos acima; qualquer outra coisa (campo a mais, tipo desconhecido) é ignorada. */
function lerEvento(dado: unknown): EventoDoCanal | null {
  if (typeof dado !== 'object' || dado === null) return null;
  const { tipo, contaId } = dado as { tipo?: unknown; contaId?: unknown };
  if (tipo === 'encerrada' || tipo === 'perdida') return { tipo };
  if (tipo === 'entrou' && typeof contaId === 'string' && contaId !== '') {
    return { tipo, contaId };
  }
  return null;
}

/** Sem BroadcastChannel no ambiente, o canal existe mas não faz nada (a aba só não avisa as outras). */
export function criarCanal(nome: string = NOME_DO_CANAL): Canal {
  if (typeof BroadcastChannel === 'undefined') {
    return { emitir: () => undefined, ouvir: () => () => undefined, fechar: () => undefined };
  }
  const canal = new BroadcastChannel(nome);
  return {
    emitir(evento) {
      // Monta a mensagem campo a campo: nada além do que o formato permite sai por aqui.
      canal.postMessage(
        evento.tipo === 'entrou'
          ? { tipo: evento.tipo, contaId: evento.contaId }
          : { tipo: evento.tipo },
      );
    },
    ouvir(quandoChegar) {
      const receptor = (mensagem: MessageEvent<unknown>) => {
        const evento = lerEvento(mensagem.data);
        if (evento !== null) quandoChegar(evento);
      };
      canal.addEventListener('message', receptor);
      return () => canal.removeEventListener('message', receptor);
    },
    fechar: () => canal.close(),
  };
}
