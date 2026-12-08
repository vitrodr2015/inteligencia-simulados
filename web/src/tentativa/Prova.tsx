import { useEffect, useMemo, useRef, useState } from 'react';
import { Alternativas } from '../questao/Alternativas';
import { Enunciado } from '../questao/Enunciado';
import { ImagemDaQuestao } from '../questao/ImagemDaQuestao';
import { paraTela } from '../questao/paraTela';
import { TextoDeApoio } from '../questao/TextoDeApoio';
import { useImagensDaProva } from '../questao/useImagensDaProva';
import { textos } from '../textos';
import type { Tentativa } from '../provas/api';
import { estaRespondida, textoDoEstado } from './estados';
import type { FilaDeRespostas } from './FilaDeRespostas';
import { MapaDeQuestoes } from './MapaDeQuestoes';
import estilos from './Prova.module.css';

const ID_DO_TITULO = 'titulo-da-questao';
const ID_DO_ENUNCIADO = 'enunciado-da-questao';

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
}

/** A prova, uma questão por tela. Responder é só `fila.registrar`: a tela não faz PUT (D254). Nunca mostra gabarito (D252). */
export function Prova({ tentativa, fila, questaoSumiu }: Propriedades) {
  const questoes = useMemo(
    () => [...tentativa.questoes].sort((a, b) => a.ordem - b.ordem).map(paraTela),
    [tentativa.questoes],
  );
  const [indice, setIndice] = useState(0);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(() => new Set());
  const [mapaAberto, setMapaAberto] = useState(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const focoPendente = useRef(false);
  const imagens = useImagensDaProva(questoes.map((questao) => questao.imagemUrl));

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
    setMarcadas((atuais) => {
      const novas = new Set(atuais);
      if (!novas.delete(questaoId)) novas.add(questaoId);
      return novas;
    });
  }

  const info = fila.estadoDe(questao.questaoId);
  const respondidas = questoes.filter((q) => estaRespondida(fila.estadoDe(q.questaoId))).length;
  const semConexao = contarSemConexao(
    fila,
    questoes.map((q) => q.questaoId),
  );
  const travada = encerramento !== null;
  const podeReenviar =
    info.estado === 'erro' && info.motivoDoErro !== 'sessao' && info.motivoDoErro !== 'permissao';
  const marcada = marcadas.has(questao.questaoId);

  return (
    <div className={estilos.prova}>
      <div className={estilos.barraSuperior}>
        <p className={estilos.progresso}>{textos.tentativa.progresso(posicao + 1, total)}</p>
        {/* Espaço reservado para o contador de tempo da fatia 4c (sem relógio nesta fatia). */}
        <div className={estilos.contador} data-espaco-do-contador="" aria-hidden="true" />
      </div>

      <p role="status" aria-live="polite" className={estilos.aviso}>
        {semConexao > 0 ? textos.tentativa.semConexao(semConexao) : ''}
      </p>
      {encerramento !== null && (
        <p role="alert" className={estilos.aviso}>
          {encerramento.motivo === 'EXPIRADA'
            ? textos.tentativa.tempoEsgotado
            : textos.tentativa.encerrada}
        </p>
      )}
      {questaoSumiu && (
        <p role="alert" className={estilos.aviso}>
          {textos.tentativa.questaoSumiu}
        </p>
      )}

      <section aria-labelledby={ID_DO_TITULO} className={estilos.questao}>
        <h2 id={ID_DO_TITULO} ref={tituloRef} tabIndex={-1} className={estilos.titulo}>
          {textos.tentativa.tituloDaQuestao(posicao + 1, total)}
        </h2>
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

        <div className={estilos.acoes}>
          <button
            type="button"
            className={estilos.botao}
            disabled={travada}
            onClick={() => fila.registrar(questao.questaoId, null)}
          >
            {textos.tentativa.deixarEmBranco}
          </button>
          <button
            type="button"
            className={estilos.botao}
            aria-pressed={marcada}
            onClick={() => alternarRevisao(questao.questaoId)}
          >
            {marcada ? textos.tentativa.desmarcarRevisar : textos.tentativa.marcarRevisar}
          </button>
        </div>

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
      </section>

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
            {textos.tentativa.mapaResumo(respondidas, total)}
          </summary>
          <div className={estilos.painelDoMapa}>
            <MapaDeQuestoes
              questoes={questoes}
              fila={fila}
              marcadas={marcadas}
              atual={posicao}
              aoEscolher={irPara}
            />
          </div>
        </details>
        <button
          type="button"
          className={estilos.botao}
          disabled={posicao === total - 1}
          onClick={() => irPara(posicao + 1)}
        >
          {textos.tentativa.proxima}
        </button>
      </div>
    </div>
  );
}
