import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { rotaDoResultado } from '../rotas';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { Alternativas } from '../questao/Alternativas';
import { Enunciado } from '../questao/Enunciado';
import { ImagemDaQuestao } from '../questao/ImagemDaQuestao';
import { paraTela } from '../questao/paraTela';
import { TextoDeApoio } from '../questao/TextoDeApoio';
import { useImagensDaProva } from '../questao/useImagensDaProva';
import { textos } from '../textos';
import type { Tentativa } from '../provas/api';
import { formatarRestante } from '../relogio/formato';
import { criarTempoRestante } from '../relogio/tempoRestante';
import { estaRespondida, textoDoEstado } from './estados';
import type { FimDoTempo } from './fimDoTempo';
import type { FilaDeRespostas } from './FilaDeRespostas';
import { ConfirmarFinalizacao } from './ConfirmarFinalizacao';
import { MapaDeQuestoes } from './MapaDeQuestoes';
import estilos from './Prova.module.css';

const ID_DO_TITULO = 'titulo-da-questao';
const ID_DO_ENUNCIADO = 'enunciado-da-questao';
const MAXIMO_DE_BOLINHAS = 10;

/** Quantas respostas ainda aguardam envio por falta de conexão (D257). */
function contarSemConexao(fila: FilaDeRespostas, ids: readonly string[]): number {
  return ids.filter((id) => {
    const info = fila.estadoDe(id);
    return info.estado === 'erro' && info.motivoDoErro === 'rede';
  }).length;
}

interface Propriedades {
  tentativa: Tentativa;
  fila: FilaDeRespostas;
  /** O servidor disse que a questão enviada não é desta tentativa (404): a tela avisa e relê a tentativa. */
  questaoSumiu: boolean;
  /** A sequência do 0:00 (D259): o contador a dispara quando chega a zero. */
  fim: FimDoTempo;
  /** As marcas de revisão que vieram do disco (D268; só as de questões desta prova valem) e quem as grava a cada mudança. */
  marcasIniciais?: readonly string[];
  aoMudarMarcas?: (questaoIds: readonly string[]) => void;
  /** O navegador disse `offline` (só uma dica, D272): adianta o aviso "Sem conexão" para o que está pendente. */
  semRede?: boolean;
  /** A aba acabou de ASSUMIR a prova de outra: o foco vai UMA vez para o título da questão ao montar (D270). */
  focarTituloAoMontar?: boolean;
}

/** A prova, uma questão por tela. Responder é só `fila.registrar`: a tela não faz PUT (D254). Nunca mostra gabarito (D252). */
export function Prova({
  tentativa,
  fila,
  questaoSumiu,
  fim,
  marcasIniciais = [],
  aoMudarMarcas,
  semRede = false,
  focarTituloAoMontar = false,
}: Propriedades) {
  const { relogio } = useAutenticacao();
  const questoes = useMemo(
    () => [...tentativa.questoes].sort((a, b) => a.ordem - b.ordem).map(paraTela),
    [tentativa.questoes],
  );
  const [indice, setIndice] = useState(0);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(() => {
    const dessaProva = new Set(tentativa.questoes.map((q) => q.questaoId));
    return new Set(marcasIniciais.filter((id) => dessaProva.has(id)));
  });
  const [mapaAberto, setMapaAberto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const origemDaConfirmacao = useRef<HTMLButtonElement | null>(null);
  const devolverFoco = useRef(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const focoPendente = useRef(false);
  const imagens = useImagensDaProva(questoes.map((questao) => questao.imagemUrl));

  // O contador (D258): só exibe; quem decide o prazo é o servidor. O 0:00 dispara a conferência, nunca o finalizar direto.
  const prazoMs = useMemo(() => {
    const valor = Date.parse(tentativa.prazoEm);
    return Number.isFinite(valor) ? valor : null;
  }, [tentativa.prazoEm]);
  const tempo = useMemo(
    () => criarTempoRestante(relogio, prazoMs, tentativa.id),
    [relogio, prazoMs, tentativa.id],
  );
  const restanteS = useSyncExternalStore(tempo.assinar, tempo.obter);
  const estadoDoFim = useSyncExternalStore(fim.ouvir, fim.estado);
  const [mensagemDeTempo, setMensagemDeTempo] = useState('');
  const ajustesVistos = useRef(0);
  useEffect(
    () =>
      tempo.aoAnunciar((limiar) => {
        // O "fim" só é anunciado quando o servidor CONFIRMA ("O tempo acabou. Enviando sua prova…"): o 0:00 local pode estar errado.
        if (limiar > 0) setMensagemDeTempo(textos.tentativa.anuncio[limiar] ?? '');
      }),
    [tempo],
  );
  useEffect(
    () =>
      fim.ouvir(() => {
        const { ajustes } = fim.estado();
        if (ajustes === ajustesVistos.current) return;
        ajustesVistos.current = ajustes;
        setMensagemDeTempo(textos.tentativa.fim.ajustou);
      }),
    [fim],
  );
  useEffect(() => {
    if (restanteS === 0) void fim.iniciar(); // single-flight: tique e visibilitychange juntos rodam uma vez só
  }, [restanteS, fim]);

  const total = questoes.length;
  const posicao = Math.min(indice, total - 1);
  const questao = questoes[posicao];
  const encerramento = fila.encerramento();
  const pendentes = fila.pendentes();
  const temPendencia = pendentes.length > 0;

  // Foco no título da questão ao trocar (nunca no primeiro desenho) e rolagem ao topo.
  useEffect(() => {
    if (!focoPendente.current) return;
    focoPendente.current = false;
    tituloRef.current?.focus();
    tituloRef.current?.scrollIntoView?.({ block: 'start' });
  }, [posicao]);

  // Ao ASSUMIR a prova de outra aba, o foco vai UMA vez para o título da questão (o h1 já o recebeu enquanto carregava).
  useEffect(() => {
    if (focarTituloAoMontar) tituloRef.current?.focus();
  }, [focarTituloAoMontar]);

  // "Voltar à prova" devolve o foco ao botão que abriu a confirmação.
  useEffect(() => {
    if (confirmando || !devolverFoco.current) return;
    devolverFoco.current = false;
    origemDaConfirmacao.current?.focus();
  }, [confirmando]);

  // Sair da página com resposta ainda não enviada pede confirmação; sem pendência, não (Q19).
  useEffect(() => {
    if (!temPendencia) return;
    const avisar = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [temPendencia]);

  if (questao === undefined) return null;

  function irPara(destino: number) {
    const alvo = Math.max(0, Math.min(total - 1, destino));
    focoPendente.current = true;
    setMapaAberto(false);
    if (alvo === posicao) {
      focoPendente.current = false;
      tituloRef.current?.focus();
      return;
    }
    setIndice(alvo);
  }

  function alternarRevisao(questaoId: string) {
    const novas = new Set(marcadas);
    if (!novas.delete(questaoId)) novas.add(questaoId);
    setMarcadas(novas);
    aoMudarMarcas?.([...novas]); // as marcas vão para o disco (store separado: uma marca nunca cria resposta pendente)
  }

  const info = fila.estadoDe(questao.questaoId);
  const respondidas = questoes.filter((q) => estaRespondida(fila.estadoDe(q.questaoId))).length;
  const semConexao = Math.max(
    contarSemConexao(
      fila,
      questoes.map((q) => q.questaoId),
    ),
    semRede ? pendentes.length : 0, // o `offline` adianta o aviso, sem esperar o primeiro PUT falhar
  );
  const travada = encerramento !== null || fila.travada();
  const fase = estadoDoFim.fase;
  // A confirmação só existe enquanto a prova conta: o 0:00 (conferindo, enviando, terminou) a fecha sozinho.
  if (confirmando && fase !== 'contando') setConfirmando(false);
  const confirmacaoAberta = confirmando && fase === 'contando';
  const podeFinalizar = fase === 'contando' && encerramento === null;
  const abrirConfirmacao = (evento: MouseEvent<HTMLButtonElement>) => {
    origemDaConfirmacao.current = evento.currentTarget;
    setConfirmando(true);
  };
  const fecharConfirmacao = (devolver: boolean) => {
    devolverFoco.current = devolver;
    setConfirmando(false);
  };
  const textoDaFase =
    fase === 'conferindo'
      ? textos.tentativa.fim.conferindo
      : fase === 'enviando'
        ? estadoDoFim.origem === 'aluno'
          ? textos.tentativa.fim.enviandoDoAluno
          : textos.tentativa.fim.enviando
        : fase === 'contando'
          ? mensagemDeTempo
          : ''; // terminou ou falhou: o alerta próprio fala; nunca sobra um "Restam 30 segundos" velho
  const podeReenviar =
    info.estado === 'erro' && info.motivoDoErro !== 'sessao' && info.motivoDoErro !== 'permissao';
  const marcada = marcadas.has(questao.questaoId);

  return (
    <div className={estilos.prova}>
      <div className={estilos.barraSuperior}>
        <p className={estilos.progresso}>{textos.tentativa.progresso(posicao + 1, total)}</p>
        {/* Reforço visual do progresso (o texto acima já diz a posição): bolinhas em prova curta, barra em prova longa. */}
        {total <= MAXIMO_DE_BOLINHAS ? (
          <div className={estilos.bolinhas} aria-hidden="true">
            {questoes.map((q, i) => (
              <span
                key={q.questaoId}
                className={
                  i === posicao
                    ? estilos.bolinhaAtual
                    : estaRespondida(fila.estadoDe(q.questaoId))
                      ? estilos.bolinhaRespondida
                      : estilos.bolinha
                }
              />
            ))}
          </div>
        ) : (
          <progress
            className={estilos.barraDeProgresso}
            max={total}
            value={posicao + 1}
            aria-hidden="true"
          />
        )}
        {/* O contador: role="timer" e SEM aria-live (não fala a cada segundo); os anúncios ficam em outra região. */}
        <div
          className={estilos.contador}
          role="timer"
          aria-label={textos.tentativa.contador.rotulo}
          data-espaco-do-contador=""
        >
          <span className={estilos.tempo}>
            {restanteS === null ? textos.tentativa.contador.semMedida : formatarRestante(restanteS)}
          </span>
          {restanteS !== null && restanteS <= 300 && (
            <span className={estilos.alertaDeTempo}>
              {textos.tentativa.contador.simboloDeAlerta}{' '}
              {restanteS <= 60
                ? textos.tentativa.contador.faltaUm
                : textos.tentativa.contador.faltamCinco}
            </span>
          )}
        </div>
      </div>

      {/* Anúncios de tempo: região SEPARADA da dos avisos de pendências (D259). */}
      <p role="status" aria-live="polite" className={estilos.aviso} data-anuncios-de-tempo="">
        {textoDaFase}
      </p>

      <p role="status" aria-live="polite" className={estilos.aviso}>
        {semConexao > 0 ? textos.tentativa.semConexao(semConexao) : ''}
      </p>
      {fase === 'terminou' && (
        <div role="alert" className={estilos.aviso}>
          <p>
            {estadoDoFim.origem === 'aluno'
              ? textos.tentativa.fim.terminouDoAluno
              : textos.tentativa.fim.terminou}
          </p>
          <div className="acoesEmBotoes">
            <Link className="botaoLink primario" to={rotaDoResultado(tentativa.id)}>
              {textos.resultado.verResultado}
            </Link>
            <Link className="botaoLink" to="/">
              {textos.tentativa.voltar}
            </Link>
          </div>
        </div>
      )}
      {fase === 'falhou' && (
        <div role="alert" className={estilos.aviso}>
          <p>
            {estadoDoFim.motivoDaFalha === 'tentativa'
              ? textos.tentativa.fim.falhouSemTentativa
              : estadoDoFim.motivoDaFalha === 'permissao'
                ? textos.tentativa.fim.falhouSemPermissao
                : textos.tentativa.fim.falhou}
          </p>
          {estadoDoFim.motivoDaFalha !== 'tentativa' &&
            estadoDoFim.motivoDaFalha !== 'permissao' && (
              <button
                type="button"
                className={estilos.botao}
                onClick={() => void fim.tentarDeNovo()}
              >
                {textos.tentativa.fim.tentarDeNovo}
              </button>
            )}
          <div className="acoesEmBotoes">
            <Link className="botaoLink" to="/">
              {textos.tentativa.voltar}
            </Link>
          </div>
        </div>
      )}
      {encerramento !== null && fase !== 'terminou' && (
        <div role="alert" className={estilos.aviso}>
          <p>
            {encerramento.motivo === 'EXPIRADA'
              ? textos.tentativa.tempoEsgotado
              : textos.tentativa.encerrada}
          </p>
          <div className="acoesEmBotoes">
            <Link className="botaoLink primario" to={rotaDoResultado(tentativa.id)}>
              {textos.resultado.verResultado}
            </Link>
          </div>
        </div>
      )}
      {questaoSumiu && (
        <p role="alert" className={estilos.aviso}>
          {textos.tentativa.questaoSumiu}
        </p>
      )}

      <section aria-labelledby={ID_DO_TITULO} className={estilos.questao}>
        <div className={estilos.cabecalhoDaQuestao}>
          <h2 id={ID_DO_TITULO} ref={tituloRef} tabIndex={-1} className={estilos.titulo}>
            {textos.tentativa.tituloDaQuestao(posicao + 1, total)}
          </h2>
          {marcada && (
            <p className={estilos.etiqueta}>
              <span aria-hidden="true">{textos.tentativa.simbolo.marcada} </span>
              {textos.tentativa.etiquetaRevisar}
            </p>
          )}
        </div>
        <TextoDeApoio questao={questao} />
        <Enunciado questao={questao} id={ID_DO_ENUNCIADO} />
        <ImagemDaQuestao
          numero={posicao + 1}
          url={questao.imagemUrl}
          estado={questao.imagemUrl === null ? { tipo: 'ok' } : imagens.estadoDe(questao.imagemUrl)}
          aoTentarDeNovo={() =>
            questao.imagemUrl !== null && imagens.tentarDeNovo(questao.imagemUrl)
          }
        />
        <Alternativas
          alternativas={questao.alternativas}
          nome={`resposta-${questao.questaoId}`}
          rotuloId={`${ID_DO_TITULO} ${ID_DO_ENUNCIADO}`}
          selecionada={typeof info.escolha === 'string' ? info.escolha : null}
          aoEscolher={(letra) => fila.registrar(questao.questaoId, letra)}
          desabilitado={travada}
        />
      </section>

      {confirmacaoAberta && (
        <ConfirmarFinalizacao
          tentativaId={tentativa.id}
          questoes={questoes}
          fila={fila}
          marcadas={marcadas}
          fim={fim}
          aoVoltar={() => fecharConfirmacao(true)}
          aoVerSalvo={() => fecharConfirmacao(false)}
        />
      )}

      <div className={estilos.barraInferior} role="group" aria-label={textos.tentativa.navegacao}>
        <button
          type="button"
          className={estilos.botao}
          disabled={posicao === 0}
          onClick={() => irPara(posicao - 1)}
        >
          {textos.tentativa.anterior}
        </button>
        <details
          className={estilos.divulgacao}
          open={mapaAberto}
          onToggle={(evento) => setMapaAberto(evento.currentTarget.open)}
        >
          <summary className={estilos.resumoDoMapa}>
            <span className={estilos.oculto}>
              {textos.tentativa.mapaResumo(respondidas, total)}
            </span>
            <span aria-hidden="true">{textos.tentativa.mapaCurto}</span>
          </summary>
          {/* Com a confirmação aberta o painel se recolhe, para não cobrir os botões dela. */}
          <div className={confirmacaoAberta ? estilos.painelRecolhido : estilos.painelDoMapa}>
            <MapaDeQuestoes
              questoes={questoes}
              fila={fila}
              marcadas={marcadas}
              atual={posicao}
              aoEscolher={irPara}
            />
            <button
              type="button"
              className={estilos.botao}
              disabled={!podeFinalizar}
              onClick={abrirConfirmacao}
            >
              {textos.tentativa.finalizar.botao}
            </button>
          </div>
        </details>
        <button
          type="button"
          className={estilos.revisar}
          aria-pressed={marcada}
          onClick={() => alternarRevisao(questao.questaoId)}
        >
          {marcada ? textos.tentativa.desmarcarRevisar : textos.tentativa.marcarRevisar}
        </button>
        {posicao === total - 1 ? (
          <button
            type="button"
            className={estilos.avancar}
            disabled={!podeFinalizar}
            onClick={abrirConfirmacao}
          >
            {textos.tentativa.finalizar.botao}
          </button>
        ) : (
          <button type="button" className={estilos.avancar} onClick={() => irPara(posicao + 1)}>
            {textos.tentativa.proxima}
          </button>
        )}
      </div>

      <div className={estilos.extras}>
        <p role="status" aria-live="polite" className={estilos.estado}>
          {textoDoEstado(info)}
        </p>
        {podeReenviar && !travada && (
          <button
            type="button"
            className={estilos.botao}
            onClick={() => fila.tentarAgora(questao.questaoId)}
          >
            {textos.tentativa.tentarAgora}
          </button>
        )}
        {restanteS !== null && (
          <button
            type="button"
            className={estilos.ouvir}
            onClick={() => setMensagemDeTempo(textos.tentativa.contador.restam(restanteS))}
          >
            {textos.tentativa.contador.ouvir}
          </button>
        )}
      </div>
    </div>
  );
}
