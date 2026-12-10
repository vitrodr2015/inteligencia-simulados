import { useQuery } from '@tanstack/react-query';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { buscarPaginaDoHistorico } from '../historico/api';
import { buscarTentativa } from '../provas/api';

export interface ProvaEmAndamento {
  readonly tentativaId: string;
  readonly titulo: string;
  /** Uma entrada por questão, na ordem da prova: já tem resposta no servidor? */
  readonly respondidas: readonly boolean[];
  /** A primeira questão sem resposta (de 1 a N), ou null se todas têm. */
  readonly proxima: number | null;
  /** O que o servidor disse que falta, em minutos (só para mostrar; quem decide o prazo é o servidor). */
  readonly minutos: number | null;
}

/**
 * A prova que o aluno deixou pela metade, para o cartão "Continuar" do início. Só LÊ: a lista do histórico (pela mesma função de sempre)
 * e o GET da tentativa. Nada é enviado e a fila não é tocada. Qualquer falha só faz o cartão não aparecer.
 */
export function useProvaEmAndamento(ativo: boolean): ProvaEmAndamento | null {
  const { api, estado } = useAutenticacao();
  const contaId = estado.status === 'logado' ? estado.usuario.id : '';
  const lista = useQuery({
    // Fora do prefixo do histórico: iniciar uma prova não dispara busca; o cartão se atualiza sempre que o início é aberto.
    queryKey: ['em-andamento', contaId],
    queryFn: () => buscarPaginaDoHistorico(api, 0),
    enabled: ativo && contaId !== '',
    refetchOnMount: 'always',
    retry: false,
  });
  const item = lista.data?.itens.find(({ status }) => status === 'EM_ANDAMENTO');
  const detalhe = useQuery({
    // Chave própria: o cache da tela da prova não é alimentado por aqui.
    queryKey: ['em-andamento', contaId, item?.id ?? ''],
    queryFn: () => buscarTentativa(api, item?.id ?? ''),
    enabled: ativo && item !== undefined,
    refetchOnMount: 'always',
    retry: false,
  });

  const dados = detalhe.data;
  if (item === undefined || dados === undefined || dados.status !== 'EM_ANDAMENTO') return null;
  const segundos = dados.tempoRestanteSegundos;
  if (typeof segundos === 'number' && segundos <= 0) return null;
  const comResposta = new Set(
    dados.respostas.filter((r) => r.alternativa !== null).map((r) => r.questaoId),
  );
  const respondidas = [...dados.questoes]
    .sort((a, b) => a.ordem - b.ordem)
    .map((q) => comResposta.has(q.questaoId));
  const primeiraSemResposta = respondidas.indexOf(false);
  return {
    tentativaId: item.id,
    titulo: item.tituloDaProva,
    respondidas,
    proxima: primeiraSemResposta < 0 ? null : primeiraSemResposta + 1,
    minutos: typeof segundos === 'number' ? Math.ceil(segundos / 60) : null,
  };
}
