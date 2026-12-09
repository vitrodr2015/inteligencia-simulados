import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { textos } from '../textos';
import { TelaDoHistorico } from './TelaDoHistorico';

/** A rota do histórico (protegida; só o aluno usa o app, D248): outro papel nem chama a API. */
export function Historico() {
  const { estado } = useAutenticacao();
  const ehAluno = estado.status === 'logado' && estado.usuario.papel === 'STUDENT';
  if (!ehAluno) return <p role="status">{textos.painel.soAlunos}</p>;
  return <TelaDoHistorico />;
}
