import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { rotaDasProvas } from '../rotas';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import { buscarPaginaDoHistorico, chaveDoHistorico, TEMPO_FRESCO_DO_HISTORICO_MS } from './api';
import { ItemDaLista } from './ItemDaLista';
import { juntarPaginas, temProximaPagina } from './paraHistorico';
import { resultadoDoHistorico, type ResultadoDoHistorico } from './resultadoDoHistorico';
import estilos from './Historico.module.css';

function MensagemDeErro({
  erro,
  aoTentarDeNovo,
}: {
  erro: ResultadoDoHistorico;
  aoTentarDeNovo: () => void;
}) {
  const t = textos.historico;
  if (erro.tipo === 'semPermissao') return <p role="alert">{t.semPermissao}</p>;
  const mensagem =
    erro.tipo === 'ocupado'
      ? erro.segundos === null
        ? t.ocupado
        : t.ocupadoComEspera(erro.segundos)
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

/**
 * A tela do histórico (D279): uma página por vez ("Carregar mais"), sem filtros. Nunca chama o resultado: só lista e leva até ele pelo
 * link. A consulta vive só na memória do React Query, com a conta na chave.
 */
export function TelaDoHistorico() {
  useTitulo(textos.historico.titulo);
  const t = textos.historico;
  const { api, estado } = useAutenticacao();
  const contaId = estado.status === 'logado' ? estado.usuario.id : '';
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);

  const consulta = useInfiniteQuery({
    queryKey: chaveDoHistorico(contaId),
    initialPageParam: 0,
    staleTime: TEMPO_FRESCO_DO_HISTORICO_MS,
    enabled: contaId !== '',
    queryFn: ({ pageParam }) => buscarPaginaDoHistorico(api, pageParam),
    getNextPageParam: (ultima) => (temProximaPagina(ultima) ? ultima.pagina + 1 : undefined),
  });

  const paginas = consulta.data?.pages;
  const { itens, ocultados } = useMemo(() => juntarPaginas(paginas ?? []), [paginas]);
  const total = paginas?.[paginas.length - 1]?.totalElementos ?? 0;

  // Depois de "Carregar mais" o foco vai ao primeiro item NOVO (o que ainda não estava na tela).
  const focoNoId = useRef<string | null>(null);
  const titulosRef = useRef(new Map<string, HTMLHeadingElement>());
  const aplicarFoco = () => {
    if (focoNoId.current === null) return;
    const titulo = titulosRef.current.get(focoNoId.current);
    if (titulo === undefined) return; // ainda não está na tela: o efeito abaixo tenta de novo quando a lista mudar
    titulo.focus();
    focoNoId.current = null;
  };
  useEffect(aplicarFoco, [itens]);

  async function carregarMais() {
    const antes = new Set(itens.map((item) => item.id));
    const resultado = await consulta.fetchNextPage();
    if (resultado.isError) return; // o que já estava carregado FICA; a mensagem e o "Tentar de novo" aparecem
    const depois = juntarPaginas(resultado.data?.pages ?? []).itens;
    const primeiroNovo = depois.find((item) => !antes.has(item.id));
    if (primeiroNovo === undefined) return;
    focoNoId.current = primeiroNovo.id;
    setTimeout(aplicarFoco, 0); // se a lista já foi pintada antes de este ponto, o efeito não roda de novo
  }

  const erroDaPrimeiraPagina = consulta.isError && consulta.data === undefined;
  const erroDeMais = consulta.isFetchNextPageError;
  const carregandoMais = consulta.isFetchingNextPage;

  return (
    <>
      <h1 ref={tituloRef} tabIndex={-1}>
        {t.titulo}
      </h1>

      {consulta.isPending && !erroDaPrimeiraPagina && <p role="status">{t.carregando}</p>}

      {erroDaPrimeiraPagina && (
        <MensagemDeErro
          erro={resultadoDoHistorico(consulta.error)}
          aoTentarDeNovo={() => void consulta.refetch()}
        />
      )}

      {consulta.isSuccess && itens.length === 0 && ocultados === 0 && (
        <>
          <p>{t.vazio}</p>
          <p>
            <Link to={rotaDasProvas()}>{t.verAsProvas}</Link>
          </p>
        </>
      )}

      {ocultados > 0 && <p role="status">{t.ocultadas(ocultados)}</p>}

      {itens.length > 0 && (
        <>
          <p role="status">{t.mostrando(itens.length, total)}</p>
          <ul className={estilos.lista}>
            {itens.map((item) => (
              <ItemDaLista
                key={item.id}
                item={item}
                ref={(elemento) => {
                  if (elemento === null) titulosRef.current.delete(item.id);
                  else titulosRef.current.set(item.id, elemento);
                }}
              />
            ))}
          </ul>
        </>
      )}

      {erroDeMais && (
        <MensagemDeErro
          erro={resultadoDoHistorico(consulta.error)}
          aoTentarDeNovo={() => void carregarMais()}
        />
      )}
      {consulta.hasNextPage && !erroDeMais && (
        <button
          type="button"
          className={estilos.botao}
          disabled={carregandoMais}
          aria-busy={carregandoMais}
          onClick={() => void carregarMais()}
        >
          {carregandoMais ? t.carregandoMais : t.carregarMais}
        </button>
      )}
      <p>
        <Link to={rotaDasProvas()}>{textos.resultado.voltarParaAsProvas}</Link>
      </p>
    </>
  );
}
