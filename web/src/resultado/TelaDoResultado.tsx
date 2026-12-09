import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { buscarTentativa, chaveDaTentativa, type Tentativa } from '../provas/api';
import { paraTela } from '../questao/paraTela';
import { rotaDaProva, rotaDasProvas, rotaDoHistorico } from '../rotas';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import {
  buscarResultado,
  chaveDoResultado,
  TEMPO_FRESCO_DO_RESULTADO_MS,
  TEMPO_NA_MEMORIA_DO_RESULTADO_MS,
} from './api';
import { juntar, type ResultadoParaTela } from './paraResultado';
import { resultadoDaBusca, type ResultadoDaBusca } from './resultadoDaBusca';
import { Revisao } from './Revisao';
import estilos from './Resultado.module.css';

/**
 * A tela do resultado (D277). Fluxo: o GET da tentativa vem PRIMEIRO e sempre fresco; só com FINALIZADA ou EXPIRADA liga o GET do
 * resultado. Com a tentativa em andamento o resultado NUNCA é pedido e nada da prova aparece. O gabarito só existe aqui.
 */
export function TelaDoResultado({ id }: { id: string }) {
  useTitulo(textos.resultado.titulo);
  const { api, estado } = useAutenticacao();
  const contaId = estado.status === 'logado' ? estado.usuario.id : '';
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);
  // Quem chegou pelo histórico volta para ele; os outros só o encontram (D280). O `state` é só um marcador do app.
  const veioDoHistorico = (useLocation().state as { de?: unknown } | null)?.de === 'historico';

  const tentativa = useQuery({
    queryKey: chaveDaTentativa(id),
    queryFn: () => buscarTentativa(api, id),
    refetchOnMount: 'always', // o status tem de ser o de agora: nunca pedir o resultado antes da hora
  });
  const dados = tentativa.data;
  const encerrada = dados !== undefined && dados.status !== 'EM_ANDAMENTO';

  const resultado = useQuery({
    queryKey: chaveDoResultado(contaId, id),
    queryFn: () => buscarResultado(api, id),
    enabled: encerrada && contaId !== '',
    staleTime: TEMPO_FRESCO_DO_RESULTADO_MS,
    gcTime: TEMPO_NA_MEMORIA_DO_RESULTADO_MS,
  });

  let busca: ResultadoDaBusca | null = null;
  if (dados === undefined && tentativa.error !== null) {
    busca = resultadoDaBusca(tentativa.error);
  } else if (dados !== undefined && dados.status === 'EM_ANDAMENTO' && !tentativa.isFetching) {
    busca = { tipo: 'emAndamento' };
  } else if (encerrada && resultado.error !== null) {
    busca = resultadoDaBusca(resultado.error);
  } else if (encerrada && resultado.data !== undefined) {
    busca = resultadoDaBusca(resultado.data);
  }

  function tentarDeNovo() {
    if (dados === undefined) void tentativa.refetch();
    else void resultado.refetch();
  }

  return (
    <>
      <h1 ref={tituloRef} tabIndex={-1}>
        {textos.resultado.titulo}
      </h1>
      {busca === null ? (
        <p role="status">{textos.resultado.carregando}</p>
      ) : busca.tipo === 'carregado' && dados !== undefined ? (
        <Corpo tentativa={dados} resultado={busca.resultado} />
      ) : (
        <Aviso busca={busca} id={id} aoTentarDeNovo={tentarDeNovo} />
      )}
      <p>
        <Link to={rotaDasProvas()}>{textos.resultado.voltarParaAsProvas}</Link>
      </p>
      <p>
        <Link to={rotaDoHistorico()}>
          {veioDoHistorico
            ? textos.resultado.voltarParaOHistorico
            : textos.resultado.verMeuHistorico}
        </Link>
      </p>
    </>
  );
}

function Aviso({
  busca,
  id,
  aoTentarDeNovo,
}: {
  busca: ResultadoDaBusca;
  id: string;
  aoTentarDeNovo: () => void;
}) {
  const t = textos.resultado;
  if (busca.tipo === 'emAndamento') {
    return (
      <>
        <p role="status">{t.ainda}</p>
        <p>
          <Link to={rotaDaProva(id)}>{t.voltarParaAProva}</Link>
        </p>
      </>
    );
  }
  if (busca.tipo === 'naoEncontrado') return <p role="alert">{t.naoEncontrado}</p>;
  if (busca.tipo === 'semPermissao') return <p role="alert">{t.semPermissao}</p>;
  const mensagem =
    busca.tipo === 'ocupado'
      ? busca.segundos === null
        ? t.ocupado
        : t.ocupadoComEspera(busca.segundos)
      : t.falhou;
  return (
    <div role="alert">
      <p>{mensagem}</p>
      <button type="button" className={estilos.botao} onClick={aoTentarDeNovo}>
        {t.tentarDeNovo}
      </button>
    </div>
  );
}

function Corpo({ tentativa, resultado }: { tentativa: Tentativa; resultado: ResultadoParaTela }) {
  const t = textos.tentativa;
  const questoes = useMemo(
    () => [...tentativa.questoes].sort((a, b) => a.ordem - b.ordem).map(paraTela),
    [tentativa.questoes],
  );
  const revisao = useMemo(() => juntar(questoes, resultado), [questoes, resultado]);
  return (
    <>
      <p>
        {tentativa.status === 'EXPIRADA'
          ? textos.resultado.situacaoExpirada
          : textos.resultado.situacaoFinalizada}
      </p>
      <p>{t.final.nota(t.numero(resultado.nota))}</p>
      <p>{t.final.total(t.numero(resultado.total))}</p>
      <p>
        {t.final.contagem(
          t.numero(resultado.acertos),
          t.numero(resultado.erros),
          t.numero(resultado.emBranco),
        )}
      </p>
      {revisao.divergente && <p role="status">{textos.resultado.divergencia}</p>}
      <Revisao revisao={revisao} />
    </>
  );
}
