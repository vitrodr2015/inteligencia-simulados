import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ehUuid, ErroDaApi } from '../api/erro';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { buscarTentativa, chaveDaTentativa, TEMPO_FRESCO_DA_TENTATIVA_MS } from '../provas/api';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import { mensagemGeral } from './mensagens';
import { NaoEncontrada } from './NaoEncontrada';

const formatoDoPrazo = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * MARCADOR da fatia 3 (D247): mostra que a tentativa começou, o código e o prazo que o servidor devolveu. A tela da prova vem
 * na fatia 4. O prazo é só exibido: quem decide o tempo é o servidor.
 */
export function Tentativa() {
  const { id } = useParams();
  if (!ehUuid(id)) return <NaoEncontrada />;
  return <MarcadorDaTentativa id={id} />;
}

function MarcadorDaTentativa({ id }: { id: string }) {
  useTitulo(textos.tentativa.titulo);
  const { api } = useAutenticacao();
  const consulta = useQuery({
    queryKey: chaveDaTentativa(id),
    queryFn: () => buscarTentativa(api, id),
    staleTime: TEMPO_FRESCO_DA_TENTATIVA_MS,
  });

  if (consulta.isPending) return <p role="status">{textos.tentativa.carregando}</p>;

  if (consulta.isError) {
    const naoExiste =
      consulta.error instanceof ErroDaApi && consulta.error.codigo === 'TENTATIVA_NAO_ENCONTRADA';
    return (
      <>
        <h1>{textos.tentativa.titulo}</h1>
        <div role="alert">
          <p>{naoExiste ? textos.tentativa.naoEncontrada : mensagemGeral(consulta.error)}</p>
          {!naoExiste && (
            <button type="button" onClick={() => void consulta.refetch()}>
              {textos.tentativa.tentarDeNovo}
            </button>
          )}
        </div>
        <p>
          <Link to="/">{textos.tentativa.voltar}</Link>
        </p>
      </>
    );
  }

  const tentativa = consulta.data;
  return (
    <>
      <h1>{textos.tentativa.titulo}</h1>
      <p>{textos.tentativa.id(tentativa.id)}</p>
      <p>{textos.tentativa.prazo(formatoDoPrazo.format(new Date(tentativa.prazoEm)))}</p>
      {tentativa.status !== 'EM_ANDAMENTO' && <p>{textos.tentativa.encerrada}</p>}
      <p>{textos.tentativa.proximaFatia}</p>
      <p>
        <Link to="/">{textos.tentativa.voltar}</Link>
      </p>
    </>
  );
}
