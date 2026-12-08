import { cliente } from '../api/cliente';
import { criarArmazenamentoDaFila } from '../fila/armazenamentoDaFila';
import { abrirBanco, criarArmazenamento, NOME_DO_BANCO } from './armazenamento';
import { criarBloqueio, gerenciadorDoNavegador } from './bloqueio';
import { criarCanal } from './canal';
import { criarGerente, type Gerente } from './gerente';

let instancia: Gerente | null = null;

/**
 * O gerente de sessão do app: UMA instância por aba, criada na primeira vez que alguém pede. Ao criar, liga o middleware (access
 * nas chamadas e renovação no 401) ao cliente do app. O access token vive na memória deste gerente (D239).
 */
export function obterGerente(): Gerente {
  if (instancia === null) {
    const banco = abrirBanco(NOME_DO_BANCO); // UMA conexão por aba, dividida entre a sessão e a fila
    instancia = criarGerente({
      api: cliente,
      armazenamento: criarArmazenamento(NOME_DO_BANCO, banco),
      armazenamentoDaFila: criarArmazenamentoDaFila(banco),
      gerenciadorDeProva: gerenciadorDoNavegador(), // undefined sem Web Locks: a prova segue sem a proteção de aba única
      bloqueio: criarBloqueio(gerenciadorDoNavegador()),
      canal: criarCanal(),
    });
    cliente.use(instancia.middleware);
  }
  return instancia;
}
