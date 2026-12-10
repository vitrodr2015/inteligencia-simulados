import { useRef, type MouseEvent } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAutenticacao } from './auth/ContextoDeAutenticacao';
import { AvisoDeAtualizacao } from './pwa/AvisoDeAtualizacao';
import { AvisoSemConexao } from './pwa/AvisoSemConexao';
import { useFocoNoTitulo } from './foco/useFocoNoTitulo';
import { rotaDoHistorico } from './rotas';
import estilos from './Layout.module.css';
import { textos } from './textos';

/** Layout mínimo e acessível: link de pular, landmarks (banner, main, contentinfo) e a língua da página no index.html. */
export function Layout() {
  const { estado } = useAutenticacao();
  const principal = useRef<HTMLElement>(null);
  useFocoNoTitulo(principal);
  // O link continua âncora sem JavaScript; com ele, o clique só move o foco (a URL não ganha #conteudo).
  function pularParaOConteudo(evento: MouseEvent<HTMLAnchorElement>) {
    evento.preventDefault();
    principal.current?.focus();
  }
  // O histórico é do aluno: só ele, e só com sessão, vê o link (D280).
  const ehAluno = estado.status === 'logado' && estado.usuario.papel === 'STUDENT';
  // O menu flutua embaixo só no início e no histórico: na prova e no resultado cobriria os botões da própria tela.
  const { pathname } = useLocation();
  const menuFlutua = ehAluno && (pathname === '/' || pathname === rotaDoHistorico());
  return (
    <>
      <a className={estilos.pular} href="#conteudo" onClick={pularParaOConteudo}>
        {textos.app.pularParaOConteudo}
      </a>
      <header className={estilos.cabecalho} data-cabecalho="">
        <Link to="/" className={estilos.marca}>
          {textos.app.nome}
        </Link>
        {ehAluno && (
          <nav
            aria-label={textos.historico.navegacao}
            className={menuFlutua ? estilos.menuFlutuante : undefined}
          >
            {menuFlutua && (
              <NavLink to="/" end>
                {textos.app.provas}
              </NavLink>
            )}
            <NavLink to={rotaDoHistorico()}>{textos.historico.linkDoCabecalho}</NavLink>
          </nav>
        )}
      </header>
      <div data-avisos="">
        <AvisoSemConexao />
        <AvisoDeAtualizacao />
      </div>
      <main id="conteudo" ref={principal} tabIndex={-1} className={estilos.principal}>
        <Outlet />
      </main>
      <footer className={`${estilos.rodape} ${menuFlutua ? estilos.comMenu : ''}`} data-rodape="">
        <p>{textos.app.rodape}</p>
      </footer>
    </>
  );
}
