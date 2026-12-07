import { erroDaResposta } from '../api/erro';
import type { components } from '../api/schema';
import type { Gerente } from '../sessao/gerente';

type Api = Gerente['api'];

/** A prova na visão do aluno (D190): só estes campos existem; os anuláveis chegam como null. */
export type ProvaDoAluno = components['schemas']['ProvaDoAlunoResponse'];
export type Tentativa = components['schemas']['TentativaResponse'];

/** Nenhuma chave de consulta leva token, e-mail ou nome (D239). O cache todo é limpo na perda de sessão e no logout. */
export const chaveDasProvas = ['provas', 'lista'] as const;
export const chaveDaTentativa = (id: string) => ['tentativa', id] as const;

/** Por quanto tempo a lista é considerada fresca (D246). */
export const TEMPO_FRESCO_DA_LISTA_MS = 60_000;

/** E a tentativa que acabou de ser iniciada (a resposta do POST entra no cache e o marcador a aproveita). */
export const TEMPO_FRESCO_DA_TENTATIVA_MS = 60_000;

export interface PaginaDeProvas {
  readonly provas: readonly ProvaDoAluno[];
  readonly pagina: number;
  readonly totalPaginas: number;
  readonly totalElementos: number;
}

/** O aluno recebe a visão resumida; qualquer item que não tenha os campos dela (a visão do ADMIN) não é mostrado. */
function ehProvaDoAluno(prova: object): prova is ProvaDoAluno {
  return 'duracaoMinutos' in prova && 'quantidadeQuestoes' in prova && 'titulo' in prova;
}

/** GET /provas: uma página (page a partir de 0; size e sort ficam no padrão da API, D246). Erro HTTP vira ErroDaApi. */
export async function buscarPaginaDeProvas(api: Api, pagina: number): Promise<PaginaDeProvas> {
  const { data, error, response } = await api.GET('/api/v1/provas', {
    params: { query: { page: String(pagina) } },
  });
  if (data === undefined) throw erroDaResposta(error, response);
  return {
    provas: data.conteudo.filter(ehProvaDoAluno),
    pagina: data.pagina,
    totalPaginas: data.totalPaginas,
    totalElementos: data.totalElementos,
  };
}

/** POST /tentativas (201 com a tentativa inteira). 409 TENTATIVA_EM_ANDAMENTO traz detalhes.tentativaId (D197). */
export async function iniciarTentativa(api: Api, provaId: string): Promise<Tentativa> {
  const { data, error, response } = await api.POST('/api/v1/tentativas', { body: { provaId } });
  if (data === undefined) throw erroDaResposta(error, response);
  return data;
}

/** GET /tentativas/{id}. */
export async function buscarTentativa(api: Api, id: string): Promise<Tentativa> {
  const { data, error, response } = await api.GET('/api/v1/tentativas/{id}', {
    params: { path: { id } },
  });
  if (data === undefined) throw erroDaResposta(error, response);
  return data;
}
