import { useParams } from 'react-router';
import { ehUuid } from '../api/erro';
import { NaoEncontrada } from '../paginas/NaoEncontrada';
import { TelaDoResultado } from './TelaDoResultado';

/**
 * A rota do resultado (protegida; só o aluno usa o app, D248). Um id que não é UUID vira "página não encontrada" sem chamar a API.
 * A `key` faz a tela recomeçar do zero ao trocar de tentativa.
 */
export function Resultado() {
  const { id } = useParams();
  if (!ehUuid(id)) return <NaoEncontrada />;
  return <TelaDoResultado key={id} id={id} />;
}
