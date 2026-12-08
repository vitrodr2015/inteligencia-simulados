import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErroDaApi } from '../api/erro';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { mensagemGeral } from '../paginas/mensagens';
import { buscarTentativa, chaveDaTentativa } from '../provas/api';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import { Prova } from './Prova';
import { TelaFinal } from './TelaFinal';
import { useFilaDeRespostas } from './useFilaDeRespostas';
import { useFimDoTempo } from './useFimDoTempo';

/**
 * A tela da prova (D253). Abre na hora com a tentativa que já está no cache (veio do POST /tentativas) e SEMPRE reconsulta o
 * GET ao montar, para restaurar as respostas que o servidor confirmou. A escolha local (pendente, em envio ou salva) nunca é
 * perdida nem sobrescrita pelo GET; a resposta do servidor só preenche questões sem escolha local.
 */
export function TelaDaProva({ id }: { id: string }) {
  useTitulo(textos.tentativa.titulo);
  const { api, estado } = useAutenticacao();
  const navegar = useNavigate();
  const clienteDeConsultas = useQueryClient();
  const contaId = estado.status === 'logado' ? estado.usuario.id : '';
  const [questaoSumiu, setQuestaoSumiu] = useState(false);

  const consulta = useQuery({
    queryKey: chaveDaTentativa(id),
    queryFn: () => buscarTentativa(api, id),
    refetchOnMount: 'always',
  });
  const recarregar = useRef(consulta.refetch);
  const statusConhecido = useRef<string | null>(null);
  useEffect(() => {
    recarregar.current = consulta.refetch;
    statusConhecido.current = consulta.data?.status ?? null;
  });

  const fila = useFilaDeRespostas({
    contaId,
    tentativaId: id,
    aoEvento: (evento) => {
      if (evento.tipo === 'tentativaDesconhecida') {
        void navegar('/', { replace: true, state: { aviso: 'tentativa-nao-encontrada' } });
        return;
      }
      if (evento.tipo === 'questaoDesconhecida') setQuestaoSumiu(true);
      // Relê a tentativa (D255), menos quando o próprio GET já disse que ela terminou ou quando o nosso encerramento (0:00 ou botão)
      // acabou de terminar: aí a tentativa já é invalidada e relida uma vez só (D263).
      if (
        fim.estado().fase !== 'terminou' &&
        (statusConhecido.current === null || statusConhecido.current === 'EM_ANDAMENTO')
      ) {
        void recarregar.current();
      }
    },
  });

  const fim = useFimDoTempo({
    contaId,
    tentativaId: id,
    fila,
    aoTerminar: (motivo) => {
      fila.encerrar(motivo); // o servidor encerrou: trava, para os reenvios e marca "não contada" o que não chegou
      // Voltar a esta rota depois mostra o estado ENCERRADO, nunca a prova de antes (D263).
      void clienteDeConsultas.invalidateQueries({ queryKey: chaveDaTentativa(id) });
    },
  });

  const dados = consulta.data;
  useEffect(() => {
    if (dados === undefined) return;
    fila.restaurar(
      dados.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
    );
    if (dados.status !== 'EM_ANDAMENTO') {
      fila.encerrar(dados.status === 'EXPIRADA' ? 'EXPIRADA' : 'FINALIZADA');
    }
  }, [dados, fila]);

  const voltar = (
    <p>
      <Link to="/">{textos.tentativa.voltar}</Link>
    </p>
  );

  if (consulta.error instanceof ErroDaApi && consulta.error.codigo === 'TENTATIVA_NAO_ENCONTRADA') {
    return (
      <>
        <h1>{textos.tentativa.titulo}</h1>
        <p role="alert">{textos.tentativa.naoEncontrada}</p>
        {voltar}
      </>
    );
  }
  if (dados === undefined) {
    if (consulta.isError) {
      return (
        <>
          <h1>{textos.tentativa.titulo}</h1>
          <div role="alert">
            <p>{mensagemGeral(consulta.error)}</p>
            <button type="button" onClick={() => void consulta.refetch()}>
              {textos.tentativa.tentarDeNovo}
            </button>
          </div>
          {voltar}
        </>
      );
    }
    return <p role="status">{textos.tentativa.carregando}</p>;
  }

  if (
    dados.status !== 'EM_ANDAMENTO' &&
    !fila.temEscolhaLocal() &&
    fim.estado().fase === 'contando'
  ) {
    // Abriu uma tentativa que já terminou: nada é enviado e nenhuma alternativa fica habilitada.
    return (
      <>
        <h1>{textos.tentativa.titulo}</h1>
        <p role="status">{textos.tentativa.encerrada}</p>
        {voltar}
      </>
    );
  }
  // A TELA FINAL (D263) substitui a prova quando o 200 do finalizar diz que a tentativa terminou: com a lista branca, ou NEUTRA, sem
  // números, se ela não veio (D267). Sem o 200 (GET do 0:00 que já viu a tentativa encerrada, ou 409), a prova segue à mostra.
  const final = fim.estado();
  if (final.fase === 'terminou' && final.resultado?.doFinalizar === true) {
    const naoContadas = [...dados.questoes]
      .sort((a, b) => a.ordem - b.ordem)
      .flatMap((questao, indice) =>
        fila.estadoDe(questao.questaoId).estado === 'naoContada' ? [indice + 1] : [],
      );
    return (
      <TelaFinal
        motivo={final.resultado.motivo}
        nota={final.resultado.nota}
        naoContadas={naoContadas}
      />
    );
  }
  if (dados.questoes.length === 0) {
    return (
      <>
        <h1>{textos.tentativa.titulo}</h1>
        <p role="status">{textos.tentativa.semQuestoes}</p>
        {voltar}
      </>
    );
  }

  return (
    <>
      <h1>{textos.tentativa.titulo}</h1>
      {consulta.isError && (
        <div role="alert">
          <p>{textos.tentativa.erroAoAtualizar}</p>
          <button type="button" onClick={() => void consulta.refetch()}>
            {textos.tentativa.tentarDeNovo}
          </button>
        </div>
      )}
      <Prova tentativa={dados} fila={fila} questaoSumiu={questaoSumiu} fim={fim} />
      {/* No fim e na falha o link já está DENTRO do aviso (D264): um só, não dois. */}
      {fim.estado().fase !== 'terminou' && fim.estado().fase !== 'falhou' && voltar}
    </>
  );
}
