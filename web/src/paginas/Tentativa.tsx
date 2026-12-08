import { useParams } from 'react-router';
import { ehUuid } from '../api/erro';
import { TelaDaProva } from '../tentativa/TelaDaProva';
import { NaoEncontrada } from './NaoEncontrada';

/**
 * /tentativas/:id (rota protegida): a tela da prova (D253). Um id que não é UUID vira "página não encontrada" sem chamar a API.
 * A `key` faz a tela recomeçar do zero (fila, mapa, marcas) ao trocar de tentativa.
 */
export function Tentativa() {
  const { id } = useParams();
  if (!ehUuid(id)) return <NaoEncontrada />;
  return <TelaDaProva key={id} id={id} />;
}
