import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { rotaDoResultado } from '../rotas';
import { textos } from '../textos';
import type { MotivoDeEncerramento, NotaDaTentativa } from './resultadoDoEnvio';

interface Propriedades {
  /** O id da tentativa, para o link "Ver resultado" (a revisão tem a sua própria rota, D280). */
  tentativaId: string;
  /** O que o servidor disse (o `status` do corpo): nunca presumido. */
  motivo: MotivoDeEncerramento | null;
  /** null: o servidor não trouxe números válidos; a tela é NEUTRA (D267). */
  nota: NotaDaTentativa | null;
  /** Os números (posição na prova) das questões cuja resposta não foi contada. */
  naoContadas: readonly number[];
}

/**
 * A tela final (D263): substitui a prova. Mostra SÓ a lista branca do finalizar (nota, total, acertos, erros, em branco) como a API
 * entrega, sem calcular nada. Nunca mostra gabarito, itens nem "certa/errada": isso é da fatia 6, que tem a sua própria rota.
 */
export function TelaFinal({ tentativaId, motivo, nota, naoContadas }: Propriedades) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);
  const t = textos.tentativa;
  return (
    <>
      <h1 ref={tituloRef} tabIndex={-1}>
        {motivo === 'EXPIRADA' ? t.final.tituloExpirada : t.final.tituloFinalizada}
      </h1>
      {motivo === 'EXPIRADA' && <p>{t.final.fraseExpirada}</p>}
      {nota === null ? (
        <p>{t.final.semNota}</p>
      ) : (
        <>
          <p>{t.final.nota(t.numero(nota.nota))}</p>
          <p>{t.final.total(t.numero(nota.total))}</p>
          <p>
            {t.final.contagem(
              t.numero(nota.acertos),
              t.numero(nota.erros),
              t.numero(nota.emBranco),
            )}
          </p>
        </>
      )}
      {naoContadas.length > 0 && (
        <p>{t.final.naoContadas(naoContadas.length, t.lista(naoContadas))}</p>
      )}
      <p>
        <Link to={rotaDoResultado(tentativaId)}>{textos.resultado.verResultado}</Link>
      </p>
      <p>
        <Link to="/">{t.voltar}</Link>
      </p>
    </>
  );
}
