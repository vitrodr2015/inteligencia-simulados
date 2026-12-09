import { Link } from 'react-router';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';

export function NaoEncontrada() {
  useTitulo(textos.naoEncontrada.titulo);
  return (
    <>
      <h1 tabIndex={-1}>{textos.naoEncontrada.titulo}</h1>
      <p>{textos.naoEncontrada.explicacao}</p>
      <p>
        <Link to="/">{textos.naoEncontrada.voltar}</Link>
      </p>
    </>
  );
}
