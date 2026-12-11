import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErroDaApi } from '../api/erro';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { mensagemGeral } from '../paginas/mensagens';
import { prefixoDoHistorico } from '../historico/api';
import { buscarTentativa, chaveDaTentativa } from '../provas/api';
import { rotaDoResultado } from '../rotas';
import type { FilaPersistente } from '../fila/filaPersistente';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import type { EventoDaFila } from './FilaDeRespostas';
import { Prova } from './Prova';
import estilos from './Prova.module.css';
import { TelaFinal } from './TelaFinal';
import { useFilaDeRespostas } from './useFilaDeRespostas';
import { useAoSairDeVerdade } from './useAoSairDeVerdade';
import { useFimDoTempo } from './useFimDoTempo';
import { usePosseDaProva } from './usePosseDaProva';

/**
 * A tela da prova (D253). Abre na hora com a tentativa que já está no cache (veio do POST /tentativas) e SEMPRE reconsulta o
 * GET ao montar, para restaurar as respostas que o servidor confirmou. A escolha local (pendente, em envio ou salva) nunca é
 * perdida nem sobrescrita pelo GET; a resposta do servidor só preenche questões sem escolha local.
 */
export function TelaDaProva({ id }: { id: string }) {
  useTitulo(textos.tentativa.titulo);
  const { estado } = useAutenticacao();
  const contaId = estado.status === 'logado' ? estado.usuario.id : '';
  // UMA aba por prova (D270): a posse vem ANTES de ler o disco e de qualquer GET.
  const posse = usePosseDaProva(contaId, id);
  const situacao = posse.estado();

  if (contaId === '' || situacao === 'verificando') {
    return <p role="status">{textos.tentativa.carregando}</p>;
  }
  if (situacao === 'outra') {
    // Outra aba é a dona: nada é lido do disco, nada é pedido e nada é enviado; esta aba assume sozinha quando ela sair.
    return (
      <>
        <h1 tabIndex={-1}>{textos.tentativa.outraAba.titulo}</h1>
        <p role="status">{textos.tentativa.outraAba.aviso}</p>
        <div className="acoesEmBotoes">
          <Link className="botaoLink" to="/">
            {textos.tentativa.voltar}
          </Link>
        </div>
      </>
    );
  }
  return (
    <ProvaDaAbaDona
      id={id}
      contaId={contaId}
      assumiu={posse.assumiu()}
      aoTelaFinal={posse.liberar}
    />
  );
}

/** O título da prova com o foco, enquanto a aba que acabou de ASSUMIR carrega (depois, o foco vai UMA vez para o título da questão). */
function TituloQueRecebeOFoco() {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h1 ref={ref} tabIndex={-1}>
      {textos.tentativa.titulo}
    </h1>
  );
}

/** A prova na aba que é a DONA (ou na que já soltou o lock, na tela final): fila no disco, GET e a tela de sempre. */
function ProvaDaAbaDona({
  id,
  contaId,
  assumiu,
  aoTelaFinal,
}: {
  id: string;
  contaId: string;
  assumiu: boolean;
  aoTelaFinal: () => void;
}) {
  const aoEventoRef = useRef<((evento: EventoDaFila) => void) | null>(null);
  const prazoRef = useRef<number | null>(null);
  const fila = useFilaDeRespostas({
    contaId,
    tentativaId: id,
    aoEvento: (evento) => aoEventoRef.current?.(evento),
    prazoEm: () => prazoRef.current,
  });
  const disco = fila.estadoDoDisco();

  return (
    <>
      {/* O armazenamento falhou (D275): a fila segue só em memória; o aviso é FIXO e a prova nunca bloqueia por isso. */}
      {disco.falhou && (
        <p role="status" className={estilos.aviso}>
          {textos.tentativa.armazenamento.falhou}
        </p>
      )}
      {/* A fila é lida do disco ANTES do primeiro GET e da prova (D271). */}
      {disco.carga !== 'pronta' ? (
        <>
          {assumiu && <TituloQueRecebeOFoco />}
          <p role="status">
            {disco.bloqueada
              ? textos.tentativa.armazenamento.bloqueado
              : textos.tentativa.carregando}
          </p>
        </>
      ) : (
        <ProvaDaTentativa
          id={id}
          fila={fila}
          aoEventoRef={aoEventoRef}
          prazoRef={prazoRef}
          assumiu={assumiu}
          aoTelaFinal={aoTelaFinal}
        />
      )}
    </>
  );
}

function ProvaDaTentativa({
  id,
  fila,
  aoEventoRef,
  prazoRef,
  assumiu,
  aoTelaFinal,
}: {
  id: string;
  fila: FilaPersistente;
  aoEventoRef: RefObject<((evento: EventoDaFila) => void) | null>;
  prazoRef: RefObject<number | null>;
  assumiu: boolean;
  aoTelaFinal: () => void;
}) {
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

  const fim = useFimDoTempo({
    contaId,
    tentativaId: id,
    fila,
    aoTerminar: (motivo) => {
      fila.encerrar(motivo); // o servidor encerrou: trava, para os reenvios e marca "não contada" o que não chegou
      // Voltar a esta rota depois mostra o estado ENCERRADO, nunca a prova de antes (D263).
      void clienteDeConsultas.invalidateQueries({ queryKey: chaveDaTentativa(id) });
      // O histórico mostra o novo status e a nota (D281): invalida; nada é buscado antes de o aluno abri-lo.
      void clienteDeConsultas.invalidateQueries({ queryKey: prefixoDoHistorico });
    },
  });

  useEffect(() => {
    aoEventoRef.current = (evento) => {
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
    };
  });

  const dados = consulta.data;
  // A TELA FINAL solta o lock da prova (D270): a fila não escreve mais e uma segunda aba que esperava vê a tentativa encerrada.
  const telaFinal =
    fim.estado().fase === 'terminou' && fim.estado().resultado?.doFinalizar === true;
  useEffect(() => {
    if (telaFinal) aoTelaFinal();
  }, [telaFinal, aoTelaFinal]);
  // SAIR DE VERDADE da tela final (o link ou a rota) apaga a fila e as marcas da tentativa (D273). Nunca na MONTAGEM: o StrictMode
  // monta, desmonta e monta de novo, e o apagamento só vale se o componente não voltou a montar.
  useAoSairDeVerdade(telaFinal, () => void fila.limparAoSairDaTelaFinal());
  const retomou = useRef(false);
  useEffect(() => {
    if (dados === undefined) return;
    const prazo = Date.parse(dados.prazoEm);
    prazoRef.current = Number.isFinite(prazo) ? prazo : null; // a validade dos registros do disco (prazoEm + 10 min)
    const encerrada = dados.status !== 'EM_ANDAMENTO';
    // O GET mostra a tentativa ENCERRADA: o que veio do disco não vale e nada é reenviado (D271).
    // Só o que VEIO DO DISCO é descartado: depois de a própria fila encerrar (200 do finalizar ou 409), o que ela gravou como
    // `naoContada` fica até o aluno sair da tela final ou até a validade (D273).
    if (encerrada && fila.encerramento() === null) {
      const ordem = [...dados.questoes].sort((a, b) => a.ordem - b.ordem).map((q) => q.questaoId);
      void fila.descartarEncerrada(ordem); // guarda em memória os NÚMEROS das questões descartadas (a 5c os usa)
    }
    fila.restaurar(
      dados.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
    );
    if (encerrada) {
      fila.encerrar(dados.status === 'EXPIRADA' ? 'EXPIRADA' : 'FINALIZADA');
    } else if (!retomou.current) {
      retomou.current = true;
      fila.retomar(); // o que estava pendente no disco é reenviado (conta conferida, recuo e Retry-After de sempre)
    }
  }, [dados, fila, prazoRef]);

  const voltar = (
    <div className="acoesEmBotoes">
      <Link className="botaoLink" to="/">
        {textos.tentativa.voltar}
      </Link>
    </div>
  );

  if (consulta.error instanceof ErroDaApi && consulta.error.codigo === 'TENTATIVA_NAO_ENCONTRADA') {
    return (
      <>
        <h1 tabIndex={-1}>{textos.tentativa.titulo}</h1>
        <p role="alert">{textos.tentativa.naoEncontrada}</p>
        {voltar}
      </>
    );
  }
  if (dados === undefined) {
    if (consulta.isError) {
      return (
        <>
          <h1 tabIndex={-1}>{textos.tentativa.titulo}</h1>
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
    return (
      <>
        {assumiu && <TituloQueRecebeOFoco />}
        <p role="status">{textos.tentativa.carregando}</p>
      </>
    );
  }

  if (
    dados.status !== 'EM_ANDAMENTO' &&
    !fila.temEscolhaLocal() &&
    fim.estado().fase === 'contando'
  ) {
    // Abriu uma tentativa que já terminou: nada é enviado e nenhuma alternativa fica habilitada. As respostas que ficaram pendentes
    // no disco e foram descartadas são ditas UMA vez por abertura (D273), com os números das questões.
    const naoEnviadas = fila.numerosDescartados();
    return (
      <>
        <h1 tabIndex={-1}>{textos.tentativa.titulo}</h1>
        <p role="status">{textos.tentativa.encerrada}</p>
        <div className="acoesEmBotoes">
          <Link className="botaoLink primario" to={rotaDoResultado(id)}>
            {textos.resultado.verResultado}
          </Link>
        </div>
        {naoEnviadas.length > 0 && <p role="status">{textos.tentativa.naoEnviadas(naoEnviadas)}</p>}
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
        tentativaId={id}
        motivo={final.resultado.motivo}
        nota={final.resultado.nota}
        naoContadas={naoContadas}
      />
    );
  }
  if (dados.questoes.length === 0) {
    return (
      <>
        <h1 tabIndex={-1}>{textos.tentativa.titulo}</h1>
        <p role="status">{textos.tentativa.semQuestoes}</p>
        {voltar}
      </>
    );
  }

  return (
    <>
      <h1 tabIndex={-1} className={estilos.tituloDaProva}>
        {textos.tentativa.titulo}
      </h1>
      {/* Ao assumir a prova de outra aba: aviso curto (suprimido se a tentativa já terminou, que tem o seu aviso). */}
      {assumiu && dados.status === 'EM_ANDAMENTO' && (
        <p role="status">{textos.tentativa.outraAba.assumiu}</p>
      )}
      {consulta.isError && (
        <div role="alert">
          <p>{textos.tentativa.erroAoAtualizar}</p>
          <button type="button" onClick={() => void consulta.refetch()}>
            {textos.tentativa.tentarDeNovo}
          </button>
        </div>
      )}
      <Prova
        tentativa={dados}
        fila={fila}
        questaoSumiu={questaoSumiu}
        fim={fim}
        marcasIniciais={fila.marcasCarregadas()}
        aoMudarMarcas={fila.gravarMarcas}
        semRede={fila.semRede()}
        focarTituloAoMontar={assumiu}
      />
      {/* No fim e na falha o link já está DENTRO do aviso (D264): um só, não dois. */}
      {fim.estado().fase !== 'terminou' && fim.estado().fase !== 'falhou' && (
        <p className={estilos.voltarNoTopo}>
          <Link to="/" aria-label={textos.tentativa.sairDaProva}>
            {textos.tentativa.voltarCurto}
          </Link>
        </p>
      )}
    </>
  );
}
