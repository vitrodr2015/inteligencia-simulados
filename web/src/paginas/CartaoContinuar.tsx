import { Link } from 'react-router';
import { rotaDaProva } from '../rotas';
import { textos } from '../textos';
import estilos from './Painel.module.css';
import type { ProvaEmAndamento } from './useProvaEmAndamento';

const MAXIMO_DE_BOLINHAS = 10;

/** O cartão roxo do início: a prova pela metade, as bolinhas do que já foi respondido e o botão para continuar. */
export function CartaoContinuar({ prova }: { prova: ProvaEmAndamento }) {
  const t = textos.painel;
  const total = prova.respondidas.length;
  const feitas = prova.respondidas.filter(Boolean).length;
  return (
    <section className={estilos.continuar} aria-label={t.emAndamento}>
      <p className={estilos.cabecaDoCartao}>
        <span>{prova.titulo}</span>
        {prova.minutos !== null && (
          <span className={estilos.minutos}>{t.minutos(prova.minutos)}</span>
        )}
      </p>
      <p className={estilos.oculto}>{t.respondidas(feitas, total)}</p>
      {total <= MAXIMO_DE_BOLINHAS ? (
        <div className={estilos.bolinhas} aria-hidden="true">
          {prova.respondidas.map((respondida, i) => (
            <span
              key={i}
              className={
                respondida
                  ? estilos.bolinhaCheia
                  : i + 1 === prova.proxima
                    ? estilos.bolinhaAtual
                    : estilos.bolinha
              }
            />
          ))}
        </div>
      ) : (
        <progress className={estilos.barra} max={total} value={feitas} aria-hidden="true" />
      )}
      <Link to={rotaDaProva(prova.tentativaId)} className={estilos.botaoContinuar}>
        {prova.proxima === null ? t.continuarAProva : t.continuarDaQuestao(prova.proxima)}
      </Link>
    </section>
  );
}
