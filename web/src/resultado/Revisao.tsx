import { useEffect, useId, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { ImagemDaQuestao } from '../questao/ImagemDaQuestao';
import { TextoDeApoio } from '../questao/TextoDeApoio';
import { Enunciado } from '../questao/Enunciado';
import { useImagensDaProva } from '../questao/useImagensDaProva';
import { textos } from '../textos';
import { Texto } from '../texto/Texto';
import {
  estadoDaLinha,
  filtrar,
  type FiltroDaRevisao,
  type LinhaDaRevisao,
  type Revisao as RevisaoDaProva,
} from './paraResultado';
import estilos from './Resultado.module.css';

type EstadoOuNulo = ReturnType<typeof estadoDaLinha>;

function chaveDoEstado(estado: EstadoOuNulo): 'certa' | 'errada' | 'emBranco' | 'indisponivel' {
  return estado === null ? 'indisponivel' : estado;
}

/**
 * A revisão: UMA questão por tela, com o mapa e o filtro (D278). O estado de cada questão é sempre dito em TEXTO e SÍMBOLO; a
 * cor só reforça. O enunciado e as alternativas vêm do GET da tentativa; o gabarito e a explicação, do resultado.
 */
export function Revisao({ revisao }: { revisao: RevisaoDaProva }) {
  const t = textos.resultado;
  const { linhas } = revisao;
  const [filtro, setFiltro] = useState<FiltroDaRevisao>('todas');
  const [posicao, setPosicao] = useState(0);
  const [aviso, setAviso] = useState('');
  const [aberta, setAberta] = useState(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const foco = useRef(false);
  const grupo = useId();
  const imagens = useImagensDaProva(linhas.map((linha) => linha.questao.imagemUrl));

  const visiveis = filtrar(linhas, filtro);
  const atual = visiveis[posicao] ?? null;
  const linha: LinhaDaRevisao | null = atual === null ? null : (linhas[atual] ?? null);

  useEffect(() => {
    if (foco.current) {
      foco.current = false;
      tituloRef.current?.focus();
    }
  }, [posicao, filtro, aberta]);

  function irPara(novaPosicao: number) {
    foco.current = true;
    setPosicao(novaPosicao);
  }

  function trocarFiltro(novo: FiltroDaRevisao) {
    setFiltro(novo);
    setPosicao(0);
    setAviso(t.filtro.mostrando(filtrar(linhas, novo).length, linhas.length));
  }

  // "Para revisar" leva direto à questão, no filtro "todas".
  function abrirQuestao(indice: number) {
    if (aberta && filtro === 'todas' && posicao === indice) {
      tituloRef.current?.focus();
      return;
    }
    setAberta(true);
    setFiltro('todas');
    setAviso('');
    irPara(indice);
  }
  const paraRevisar = filtrar(linhas, 'erradas');

  return (
    <section aria-labelledby={`${grupo}-revisao`} className={estilos.revisao}>
      {paraRevisar.length > 0 && (
        <>
          <p id={`${grupo}-para-revisar`} className={estilos.tituloParaRevisar}>
            {t.paraRevisar.titulo}
          </p>
          <ul className={estilos.paraRevisar} aria-labelledby={`${grupo}-para-revisar`}>
            {paraRevisar.map((indice) => {
              const dela = linhas[indice];
              const item = dela?.item;
              if (!dela || !item || 'indisponivel' in item) return null;
              const emBranco = item.marcada === null;
              return (
                <li key={dela.questao.questaoId}>
                  <button
                    type="button"
                    className={estilos.cartao}
                    onClick={() => abrirQuestao(indice)}
                  >
                    <span
                      aria-hidden="true"
                      className={emBranco ? estilos.numeroEmBranco : estilos.numeroErrado}
                    >
                      {dela.numero}
                    </span>
                    <span className={estilos.textoDoCartao}>
                      <strong>{t.paraRevisar.questao(dela.numero)}</strong>
                      <span className={estilos.detalhe}>
                        {item.marcada === null
                          ? t.paraRevisar.emBranco(item.gabarito)
                          : t.paraRevisar.errada(item.marcada, item.gabarito)}
                      </span>
                    </span>
                    <span aria-hidden="true" className={estilos.seta}>
                      {t.paraRevisar.seta}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {/* A revisão completa fica recolhida: abre pelo botão ou por um cartão de "Para revisar". */}
      <details open={aberta} onToggle={(evento) => setAberta(evento.currentTarget.open)}>
        <summary className={estilos.verTodas}>{t.verAsQuestoes(linhas.length)}</summary>
        <h2 id={`${grupo}-revisao`}>{t.revisao}</h2>

        <div className={estilos.filtro}>
          <p id={`${grupo}-legenda`} className={estilos.legendaDoFiltro}>
            {t.filtro.legenda}
          </p>
          <div role="radiogroup" aria-labelledby={`${grupo}-legenda`}>
            {(['todas', 'erradas'] as const).map((opcao) => (
              <label key={opcao} className={estilos.opcao}>
                <input
                  type="radio"
                  name={`${grupo}-filtro`}
                  value={opcao}
                  checked={filtro === opcao}
                  onChange={() => trocarFiltro(opcao)}
                />{' '}
                {t.filtro[opcao]}
              </label>
            ))}
          </div>
        </div>
        <p role="status">{aviso}</p>

        {linha === null ? (
          <div>
            <p>{linhas.length === 0 ? textos.tentativa.semQuestoes : t.filtro.nenhuma}</p>
            {filtro === 'erradas' && (
              <button type="button" className={estilos.botao} onClick={() => trocarFiltro('todas')}>
                {t.filtro.verTodas}
              </button>
            )}
          </div>
        ) : (
          <>
            <details className={estilos.mapaDetalhes}>
              <summary>{t.mapa.resumo}</summary>
              <nav aria-label={t.mapa.nome}>
                <ol className={estilos.mapa}>
                  {visiveis.map((indice, ordem) => {
                    const dela = linhas[indice];
                    if (dela === undefined) return null;
                    const chave = chaveDoEstado(estadoDaLinha(dela));
                    return (
                      <li key={dela.questao.questaoId}>
                        <button
                          type="button"
                          className={estilos.itemDoMapa}
                          aria-current={ordem === posicao ? 'true' : undefined}
                          aria-label={t.mapa.nomeDoItem(dela.numero, t.estadoNoMapa[chave])}
                          onClick={() => irPara(ordem)}
                        >
                          <span aria-hidden="true">{dela.numero}</span>
                          <span aria-hidden="true" className={estilos.simbolo}>
                            {t.simboloNoMapa[chave]}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <p className={estilos.legenda}>{t.mapa.legenda}</p>
              </nav>
            </details>

            <Questao
              linha={linha}
              total={linhas.length}
              tituloRef={tituloRef}
              imagem={
                linha.questao.imagemUrl === null
                  ? { tipo: 'ok' }
                  : imagens.estadoDe(linha.questao.imagemUrl)
              }
              aoTentarDeNovoAImagem={() =>
                linha.questao.imagemUrl !== null && imagens.tentarDeNovo(linha.questao.imagemUrl)
              }
            />

            <div className={estilos.acoes}>
              <button
                type="button"
                className={estilos.botao}
                disabled={posicao === 0}
                onClick={() => irPara(posicao - 1)}
              >
                {t.anterior}
              </button>
              <button
                type="button"
                className={estilos.botao}
                disabled={posicao >= visiveis.length - 1}
                onClick={() => irPara(posicao + 1)}
              >
                {t.proxima}
              </button>
            </div>
          </>
        )}
      </details>
    </section>
  );
}

function Questao({
  linha,
  total,
  tituloRef,
  imagem,
  aoTentarDeNovoAImagem,
}: {
  linha: LinhaDaRevisao;
  total: number;
  tituloRef: RefObject<HTMLHeadingElement | null>;
  imagem: ComponentProps<typeof ImagemDaQuestao>['estado'];
  aoTentarDeNovoAImagem: () => void;
}) {
  const t = textos.resultado;
  const { questao, item } = linha;
  const idDoTitulo = useId();
  const idDoEnunciado = useId();
  const valido = item !== null && !('indisponivel' in item) ? item : null;
  const chave = chaveDoEstado(estadoDaLinha(linha));

  return (
    <article aria-labelledby={idDoTitulo} className={estilos.questao}>
      <h2 id={idDoTitulo} ref={tituloRef} tabIndex={-1} className={estilos.titulo}>
        {t.tituloDaQuestao(linha.numero, total)}
      </h2>
      <p className={estilos.estado}>{t.estado[chave]}</p>
      <TextoDeApoio questao={questao} />
      <Enunciado questao={questao} id={idDoEnunciado} />
      <ImagemDaQuestao
        numero={linha.numero}
        url={questao.imagemUrl}
        estado={imagem}
        aoTentarDeNovo={aoTentarDeNovoAImagem}
      />
      <ul className={estilos.alternativas} aria-labelledby={idDoEnunciado}>
        {questao.alternativas.map(({ letra, texto }) => {
          const ehGabarito = valido !== null && valido.gabarito === letra;
          const ehMarcada = valido !== null && valido.marcada === letra;
          return (
            <li
              key={letra}
              className={
                ehGabarito
                  ? estilos.alternativaCerta
                  : ehMarcada
                    ? estilos.alternativaErrada
                    : estilos.alternativa
              }
            >
              <span className={estilos.letra}>{textos.questao.rotuloDaAlternativa(letra)}</span>{' '}
              <Texto texto={texto} />
              {ehMarcada && (
                <strong className={estilos.marca}>
                  {' '}
                  {ehGabarito ? t.alternativa.suaCerta : t.alternativa.suaErrada}
                </strong>
              )}
              {ehGabarito && !ehMarcada && (
                <strong className={estilos.marca}> {t.alternativa.certa}</strong>
              )}
            </li>
          );
        })}
      </ul>
      {valido !== null && (
        <section aria-labelledby={`${idDoTitulo}-explicacao`}>
          <h3 id={`${idDoTitulo}-explicacao`}>{t.explicacao}</h3>
          {valido.explicacao === null ? (
            <p>{t.semExplicacao}</p>
          ) : (
            <div className={estilos.explicacao}>
              <Texto texto={valido.explicacao} />
            </div>
          )}
        </section>
      )}
    </article>
  );
}
