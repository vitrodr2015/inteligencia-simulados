import { textos } from '../textos';
import estilos from './Acesso.module.css';

/** A faixa roxa das telas de entrar e criar conta: o lema e as bolinhas do gabarito. Só enfeite, o título da tela é o h1 abaixo. */
export function Capa() {
  const [primeira, segunda, destaque] = textos.app.lema;
  return (
    <div className={estilos.capa}>
      <p className={estilos.lema}>
        <span>{primeira}</span> <span>{segunda}</span> <span>{destaque}</span>
      </p>
      <div className={estilos.bolinhas} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}
