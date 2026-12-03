import { Link, Outlet } from 'react-router';
import estilos from './Layout.module.css';
import { textos } from './textos';

/** Layout mínimo e acessível: link de pular, landmarks (banner, main, contentinfo) e a língua da página no index.html. */
export function Layout() {
  return (
    <>
      <a className={estilos.pular} href="#conteudo">
        {textos.app.pularParaOConteudo}
      </a>
      <header className={estilos.cabecalho}>
        <Link to="/" className={estilos.marca}>
          {textos.app.nome}
        </Link>
      </header>
      <main id="conteudo" tabIndex={-1} className={estilos.principal}>
        <Outlet />
      </main>
      <footer className={estilos.rodape}>
        <p>{textos.app.rodape}</p>
      </footer>
    </>
  );
}
