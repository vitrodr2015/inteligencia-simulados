import { forwardRef } from 'react';
import { Link } from 'react-router';
import { ESTADO_VINDO_DO_HISTORICO, rotaDaProva, rotaDoResultado } from '../rotas';
import { textos } from '../textos';
import { formatarInstante } from './formato';
import { acaoDoItem, notaDoItem, type ItemDoHistorico } from './paraHistorico';
import estilos from './Historico.module.css';

/**
 * Uma tentativa na lista. O título é TEXTO (o React escapa). O status vem em texto E símbolo, nunca só por cor. EM_ANDAMENTO nunca
 * mostra nota nem "Ver resultado"; as encerradas mostram "Nota: X de Y questões" ou "Nota indisponível" e o link do resultado.
 * Os links saem de `rotas.ts`.
 */
export const ItemDaLista = forwardRef<HTMLHeadingElement, { item: ItemDoHistorico }>(
  function ItemDaLista({ item }, titulo) {
    const t = textos.historico;
    const nota = notaDoItem(item);
    const acao = acaoDoItem(item);
    return (
      <li className={estilos.item}>
        <h2 ref={titulo} tabIndex={-1} className={estilos.tituloDoItem}>
          {item.tituloDaProva}
        </h2>
        <p>{t.iniciadaEm(formatarInstante(item.iniciadaEm))}</p>
        <p className={estilos.status}>{t.status[item.status]}</p>
        {nota.tipo === 'nota' && <p>{t.nota(nota.acertos, nota.total)}</p>}
        {nota.tipo === 'indisponivel' && <p>{t.notaIndisponivel}</p>}
        {acao === 'retomar' ? (
          <Link
            to={rotaDaProva(item.id)}
            className={`${estilos.acao} ${estilos.retomar}`}
            aria-label={t.retomarProva(item.tituloDaProva)}
          >
            {t.retomar}
          </Link>
        ) : (
          <Link
            to={rotaDoResultado(item.id)}
            state={ESTADO_VINDO_DO_HISTORICO}
            className={estilos.acao}
            aria-label={t.verResultadoDaProva(item.tituloDaProva)}
          >
            {t.verResultado}
          </Link>
        )}
      </li>
    );
  },
);
