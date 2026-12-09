import { Link, Outlet } from 'react-router';
import { useAutenticacao } from './auth/ContextoDeAutenticacao';
import { AvisoDeAtualizacao } from './pwa/AvisoDeAtualizacao';
import { AvisoSemConexao } from './pwa/AvisoSemConexao';
import { rotaDoHistorico } from './rotas';
import estilos from './Layout.module.css';
import { textos } from './textos';

/** Layout mínimo e acessível: link de pular, landmarks (banner, main, contentinfo) e a língua da página no index.html. */
export function Layout() {
  const { estado } = useAutenticacao();
  // O histórico é do aluno: só ele, e só com sessão, vê o link (D280).
  const ehAluno = estado.status === 'logado' && estado.usuario.papel === 'STUDENT';
  return (
    <>
      <a className={estilos.pular} href="#conteudo">
        {textos.app.pularParaOConteudo}
      </a>
      <header className={estilos.cabecalho}>
        <Link to="/" className={estilos.marca}>
          {textos.app.nome}
        </Link>
        {ehAluno && (
          <nav aria-label={textos.historico.navegacao}>
            <Link to={rotaDoHistorico()}>{textos.historico.linkDoCabecalho}</Link>
          </nav>
        )}
      </header>
      <AvisoSemConexao />
      <AvisoDeAtualizacao />
      <main id="conteudo" tabIndex={-1} className={estilos.principal}>
        <Outlet />
      </main>
      <footer className={estilos.rodape}>
        <p>{textos.app.rodape}</p>
      </footer>
    </>
  );
}
