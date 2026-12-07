import { useState } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { ListaDeProvas } from '../provas/ListaDeProvas';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';

/** Página inicial de quem está logado (rota protegida). O nome vem da API e é mostrado como texto (o React escapa). */
export function Painel() {
  const { estado, sair } = useAutenticacao();
  const [saindo, setSaindo] = useState(false);
  const nome = estado.status === 'logado' ? estado.usuario.nome : '';
  // D248: só o aluno (STUDENT) usa o app; os outros papéis levam 403 em /provas e /tentativas, então nem se chama a API.
  const ehAluno = estado.status === 'logado' && estado.usuario.papel === 'STUDENT';
  useTitulo(nome ? textos.painel.titulo(nome) : textos.app.nome);

  async function aoSair() {
    if (saindo) return;
    setSaindo(true);
    try {
      await sair(); // o ouvinte do gerente leva ao login
    } finally {
      setSaindo(false);
    }
  }

  return (
    <>
      <h1>{textos.painel.titulo(nome)}</h1>
      {ehAluno ? <ListaDeProvas /> : <p role="status">{textos.painel.soAlunos}</p>}
      <button type="button" onClick={() => void aoSair()} disabled={saindo}>
        {saindo ? textos.painel.saindo : textos.painel.sair}
      </button>
    </>
  );
}
