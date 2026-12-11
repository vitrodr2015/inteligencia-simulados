import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ErroDaApi, tentativaIdDoErro } from '../api/erro';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { prefixoDoHistorico } from '../historico/api';
import { mensagemGeral } from '../paginas/mensagens';
import { textos } from '../textos';
import {
  buscarPaginaDeProvas,
  chaveDaTentativa,
  chaveDasProvas,
  iniciarTentativa,
  TEMPO_FRESCO_DA_LISTA_MS,
  type ProvaDoAluno,
} from './api';
import estilos from './Provas.module.css';

/** O que a tela mostra junto de uma prova depois de um Iniciar que não deu certo. */
type Aviso = { mensagem: string; retomarId: string | null };

function resumoDaProva(prova: ProvaDoAluno): string[] {
  const anoSemestre = textos.provas.anoSemestre(prova.ano, prova.semestre);
  return [
    ...(anoSemestre === '' ? [] : [anoSemestre]),
    ...(prova.banca === null ? [] : [textos.provas.banca(prova.banca)]),
    textos.provas.questoes(prova.quantidadeQuestoes),
    textos.provas.duracao(prova.duracaoMinutos),
  ];
}

/** Lista de provas do aluno (D246): "Carregar mais", sem filtros, e o Iniciar de cada prova (D247). */
export function ListaDeProvas() {
  const { api } = useAutenticacao();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const local = useLocation();
  const tentativaSumiu =
    (local.state as { aviso?: unknown } | null)?.aviso === 'tentativa-nao-encontrada';
  const trava = useRef(false);
  const [iniciandoId, setIniciandoId] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<Record<string, Aviso>>({});

  const consulta = useInfiniteQuery({
    queryKey: chaveDasProvas,
    initialPageParam: 0,
    staleTime: TEMPO_FRESCO_DA_LISTA_MS,
    queryFn: ({ pageParam }) => buscarPaginaDeProvas(api, pageParam),
    getNextPageParam: (ultima) =>
      ultima.pagina + 1 < ultima.totalPaginas ? ultima.pagina + 1 : undefined,
  });

  async function iniciar(prova: ProvaDoAluno) {
    if (trava.current) return; // sem envio duplicado, mesmo com duplo clique
    trava.current = true;
    setIniciandoId(prova.id);
    setAvisos((atuais) => {
      const restantes = { ...atuais };
      delete restantes[prova.id];
      return restantes;
    });
    try {
      const tentativa = await iniciarTentativa(api, prova.id);
      consultas.setQueryData(chaveDaTentativa(tentativa.id), tentativa);
      // A tentativa nova entra no histórico (D281): invalida; nada é buscado enquanto a tela do histórico não estiver aberta.
      void consultas.invalidateQueries({ queryKey: prefixoDoHistorico });
      void navegar(`/tentativas/${tentativa.id}`);
    } catch (erro) {
      let aviso: Aviso;
      if (
        erro instanceof ErroDaApi &&
        erro.status === 409 &&
        erro.codigo === 'TENTATIVA_EM_ANDAMENTO'
      ) {
        aviso = { mensagem: textos.provas.emAndamento, retomarId: tentativaIdDoErro(erro) };
      } else if (
        erro instanceof ErroDaApi &&
        erro.status === 400 &&
        erro.campos.some(({ campo }) => campo === 'provaId')
      ) {
        // Prova inexistente ou não publicada (D193): a lista está velha, então é buscada de novo.
        aviso = { mensagem: textos.provas.indisponivel, retomarId: null };
        void consultas.invalidateQueries({ queryKey: chaveDasProvas });
      } else if (erro instanceof ErroDaApi && erro.codigo === 'ENTITLEMENT_NEGADO') {
        aviso = { mensagem: textos.provas.semAcesso, retomarId: null };
      } else {
        aviso = { mensagem: mensagemGeral(erro), retomarId: null };
      }
      setAvisos((atuais) => ({ ...atuais, [prova.id]: aviso }));
    } finally {
      trava.current = false;
      setIniciandoId(null);
    }
  }

  const provas = consulta.data?.pages.flatMap((pagina) => pagina.provas) ?? [];
  const total = consulta.data?.pages[0]?.totalElementos ?? 0;

  return (
    <section aria-labelledby="titulo-das-provas">
      <h2 id="titulo-das-provas">{textos.provas.titulo}</h2>
      {tentativaSumiu && <p role="alert">{textos.provas.tentativaSumiu}</p>}
      {/* Região "viva": o leitor de tela anuncia o carregamento sem tirar o foco de onde está. */}
      <p role="status" aria-live="polite">
        {consulta.isPending
          ? textos.provas.carregando
          : consulta.isFetchingNextPage
            ? textos.provas.carregandoMais
            : ''}
      </p>

      {consulta.isError && consulta.data === undefined && (
        <div role="alert">
          <p>{mensagemGeral(consulta.error)}</p>
          <button type="button" onClick={() => void consulta.refetch()}>
            {textos.provas.tentarDeNovo}
          </button>
        </div>
      )}

      {consulta.isSuccess && provas.length === 0 && <p>{textos.provas.vazio}</p>}

      {provas.length > 0 && (
        <>
          <p className={estilos.oculto}>{textos.provas.total(provas.length, total)}</p>
          <ul className={estilos.lista}>
            {provas.map((prova) => {
              const aviso = avisos[prova.id];
              return (
                <li key={prova.id} className={estilos.item}>
                  {/* O canhoto é enfeite: a quantidade de questões já está no resumo, em texto. */}
                  <div className={estilos.canhoto} aria-hidden="true">
                    <strong>{prova.quantidadeQuestoes}</strong>
                    {textos.provas.canhoto(prova.quantidadeQuestoes)}
                  </div>
                  <div className={estilos.corpo}>
                    <h3>{prova.titulo}</h3>
                    <p className={estilos.oculto}>{resumoDaProva(prova).join(' · ')}</p>
                    <p aria-hidden="true">{textos.provas.duracao(prova.duracaoMinutos)}</p>
                    {/* O botão cobre o ingresso inteiro; a bolinha à direita é o desenho dele. */}
                    <button
                      type="button"
                      className={estilos.iniciar}
                      aria-label={textos.provas.iniciarProva(prova.titulo)}
                      disabled={iniciandoId !== null}
                      onClick={() => void iniciar(prova)}
                    >
                      <span
                        className={iniciandoId === prova.id ? estilos.iniciando : estilos.oculto}
                      >
                        {iniciandoId === prova.id ? textos.provas.iniciando : textos.provas.iniciar}
                      </span>
                    </button>
                    {aviso && (
                      <div role="alert">
                        <p>{aviso.mensagem}</p>
                        {aviso.retomarId !== null && (
                          // Navegar é um LINK para o leitor de tela, com a aparência de botão.
                          <Link to={`/tentativas/${aviso.retomarId}`} className={estilos.retomar}>
                            {textos.provas.retomar}
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {consulta.isFetchNextPageError && (
        <div role="alert">
          <p>{mensagemGeral(consulta.error)}</p>
        </div>
      )}
      {consulta.hasNextPage && (
        <button
          type="button"
          className={estilos.botao}
          disabled={consulta.isFetchingNextPage}
          onClick={() => void consulta.fetchNextPage()}
        >
          {consulta.isFetchNextPageError ? textos.provas.tentarDeNovo : textos.provas.carregarMais}
        </button>
      )}
    </section>
  );
}
