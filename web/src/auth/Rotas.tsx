import { Navigate, Outlet, useLocation } from 'react-router';
import { textos } from '../textos';
import { useAutenticacao } from './ContextoDeAutenticacao';

function Restaurando() {
  // Enquanto a sessão é restaurada, nada de tela de login piscando: só este aviso.
  return <p role="status">{textos.sessao.restaurando}</p>;
}

function Indisponivel() {
  const { tentarRestaurarDeNovo } = useAutenticacao();
  return (
    <div role="alert">
      <p>{textos.sessao.indisponivel}</p>
      <button type="button" onClick={tentarRestaurarDeNovo}>
        {textos.sessao.tentarDeNovo}
      </button>
    </div>
  );
}

/** Só entra quem está logado; o anônimo vai ao login e volta para cá depois (state.de). */
export function RotaProtegida() {
  const { estado } = useAutenticacao();
  const local = useLocation();

  if (estado.status === 'restaurando') return <Restaurando />;
  if (estado.status === 'indisponivel') return <Indisponivel />;
  if (estado.status === 'anonimo') {
    return <Navigate to="/entrar" replace state={{ de: `${local.pathname}${local.search}` }} />;
  }
  return <Outlet />;
}

/** Login e cadastro: quem já está logado vai para onde queria ir (ou para o início). */
export function RotaPublica() {
  const { estado } = useAutenticacao();
  const local = useLocation();

  if (estado.status === 'restaurando') return <Restaurando />;
  if (estado.status === 'indisponivel') return <Indisponivel />;
  if (estado.status === 'logado') {
    const de = (local.state as { de?: unknown } | null)?.de;
    // Só caminho do próprio app; qualquer outra coisa (por exemplo, //outro-site) vira o início.
    const destino = typeof de === 'string' && /^\/(?!\/)/.test(de) ? de : '/';
    return <Navigate to={destino} replace />;
  }
  return <Outlet />;
}
