import { useEffect, useId, useRef, useState } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { textos } from '../textos';
import { aindaAdotaveis, compararComOServidor, type Diferenca } from './conferencia';
import { conferirTentativa } from './envio';
import type { FilaDeRespostas } from './FilaDeRespostas';
import type { FimDoTempo } from './fimDoTempo';
import estilos from './Prova.module.css';

/** Tempo máximo do GET de conferência ao abrir a confirmação (D265): passado isto, avisa e deixa finalizar. */
export const TEMPO_DA_CONFERENCIA_MS = 2000;

type Conferencia =
  | { readonly tipo: 'conferindo' }
  | { readonly tipo: 'igual' }
  | { readonly tipo: 'falhou' }
  | { readonly tipo: 'diferente'; readonly diferencas: readonly Diferenca[] };

interface Propriedades {
  tentativaId: string;
  /** As questões na ordem da prova: a posição + 1 é o número que o aluno vê. */
  questoes: readonly { questaoId: string }[];
  fila: FilaDeRespostas;
  marcadas: ReadonlySet<string>;
  fim: FimDoTempo;
  /** "Voltar à prova": fecha e devolve o foco ao botão que abriu. */
  aoVoltar: () => void;
  /** "Ver o que está salvo": a tela já adotou o valor do servidor; fecha e volta à prova para o aluno conferir. */
  aoVerSalvo: () => void;
}

/**
 * A confirmação EM LINHA de "Finalizar prova" (D264 e D265): uma seção no fluxo da página, não um modal. O cronômetro não pausa e
 * nada é travado ao abrir. Ao abrir, confere com o servidor (GET, no máximo 2 s) e, se houver diferença, deixa o ALUNO decidir.
 */
export function ConfirmarFinalizacao({
  tentativaId,
  questoes,
  fila,
  marcadas,
  fim,
  aoVoltar,
  aoVerSalvo,
}: Propriedades) {
  const { api, relogio } = useAutenticacao();
  const idDoTitulo = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const [conferencia, setConferencia] = useState<Conferencia>({ tipo: 'conferindo' });
  const fase = fim.estado().fase;

  useEffect(() => {
    tituloRef.current?.focus();
    tituloRef.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  useEffect(() => {
    let ativo = true;
    const controlador = new AbortController();
    const limite = setTimeout(() => controlador.abort(), TEMPO_DA_CONFERENCIA_MS);
    conferirTentativa(api, relogio, tentativaId, controlador.signal).then(
      ({ tentativa }) => {
        clearTimeout(limite);
        if (!ativo) return;
        const diferencas = compararComOServidor(
          fila,
          questoes.map((q) => q.questaoId),
          tentativa.respostas.map(({ questaoId, alternativa }) => ({ questaoId, alternativa })),
        );
        setConferencia(
          diferencas.length === 0 ? { tipo: 'igual' } : { tipo: 'diferente', diferencas },
        );
      },
      () => {
        clearTimeout(limite);
        if (ativo) setConferencia({ tipo: 'falhou' });
      },
    );
    return () => {
      ativo = false;
      clearTimeout(limite);
      controlador.abort();
    };
    // Roda UMA vez por abertura: a conferência é uma fotografia de quando o aluno abriu a confirmação.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ids = questoes.map((q) => q.questaoId);
  const emBranco = ids.filter((id) => {
    const { escolha } = fila.estadoDe(id);
    return escolha === undefined || escolha === null;
  }).length;
  const marcadasNaProva = ids.filter((id) => marcadas.has(id)).length;
  const naoConfirmadas = fila.pendentes().length;
  const podeFinalizar = fase === 'contando' && conferencia.tipo !== 'conferindo';

  function verSalvo() {
    if (conferencia.tipo !== 'diferente') return;
    const adotaveis = aindaAdotaveis(fila, conferencia.diferencas);
    fila.adotarDoServidor(
      adotaveis.map(({ questaoId, doServidor }) => ({ questaoId, alternativa: doServidor })),
    );
    aoVerSalvo();
  }

  return (
    <section aria-labelledby={idDoTitulo} className={estilos.confirmacao}>
      <h2 id={idDoTitulo} ref={tituloRef} tabIndex={-1} className={estilos.titulo}>
        {textos.tentativa.finalizar.titulo}
      </h2>
      <p>{textos.tentativa.finalizar.aviso}</p>
      <ul>
        <li>{textos.tentativa.finalizar.emBranco(emBranco)}</li>
        <li>{textos.tentativa.finalizar.marcadas(marcadasNaProva)}</li>
      </ul>
      {naoConfirmadas > 0 && <p>{textos.tentativa.finalizar.naoConfirmadas(naoConfirmadas)}</p>}

      <div role="status" aria-live="polite">
        {conferencia.tipo === 'conferindo' && <p>{textos.tentativa.finalizar.conferindo}</p>}
        {conferencia.tipo === 'falhou' && <p>{textos.tentativa.finalizar.naoConferiu}</p>}
        {conferencia.tipo === 'diferente' && (
          <p>
            {textos.tentativa.finalizar.diferenca(
              textos.tentativa.lista(
                conferencia.diferencas
                  .map((d) => ids.indexOf(d.questaoId) + 1)
                  .sort((a, b) => a - b),
              ),
              conferencia.diferencas.length,
            )}
          </p>
        )}
      </div>

      <div className={estilos.acoes}>
        {conferencia.tipo === 'diferente' && (
          <button type="button" className={estilos.botao} onClick={verSalvo}>
            {textos.tentativa.finalizar.verSalvo}
          </button>
        )}
        <button
          type="button"
          className={estilos.botao}
          disabled={!podeFinalizar}
          onClick={() => void fim.finalizarAgora()}
        >
          {conferencia.tipo === 'diferente'
            ? textos.tentativa.finalizar.finalizarMesmoAssim
            : textos.tentativa.finalizar.confirmar}
        </button>
        <button type="button" className={estilos.botao} onClick={aoVoltar}>
          {textos.tentativa.finalizar.voltarAProva}
        </button>
      </div>
    </section>
  );
}
