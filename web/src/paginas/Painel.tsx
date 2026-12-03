import { useState } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';

/** Página inicial de quem está logado (rota protegida). O nome vem da API e é mostrado como texto (o React escapa). */
export function Painel() {
  const { estado, sair } = useAutenticacao();
  const [saindo, setSaindo] = useState(false);
  const nome = estado.status === 'logado' ? estado.usuario.nome : '';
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
      <p>{textos.painel.explicacao}</p>
      <button type="button" onClick={() => void aoSair()} disabled={saindo}>
        {saindo ? textos.painel.saindo : textos.painel.sair}
      </button>
    </>
  );
}
