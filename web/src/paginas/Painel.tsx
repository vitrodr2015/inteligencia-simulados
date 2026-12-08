import { useEffect, useRef, useState } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { ListaDeProvas } from '../provas/ListaDeProvas';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';

/** Página inicial de quem está logado (rota protegida). O nome vem da API e é mostrado como texto (o React escapa). */
export function Painel() {
  const { estado, sair, pendentesDaConta, apagarFilaDaConta } = useAutenticacao();
  const [saindo, setSaindo] = useState(false);
  /** Quantas respostas ainda não enviadas a conta tem: a pergunta do logout (D274) está na tela enquanto for um número. */
  const [pergunta, setPergunta] = useState<number | null>(null);
  const perguntaRef = useRef<HTMLParagraphElement>(null);
  const nome = estado.status === 'logado' ? estado.usuario.nome : '';
  // D248: só o aluno (STUDENT) usa o app; os outros papéis levam 403 em /provas e /tentativas, então nem se chama a API.
  const ehAluno = estado.status === 'logado' && estado.usuario.papel === 'STUDENT';
  useTitulo(nome ? textos.painel.titulo(nome) : textos.app.nome);

  useEffect(() => {
    if (pergunta !== null) perguntaRef.current?.focus();
  }, [pergunta]);

  /** Apaga a fila da conta (se der) e só então desloga: o logout nunca é bloqueado por falha do disco. */
  async function limparESair() {
    await apagarFilaDaConta();
    await sair(); // o ouvinte do gerente leva ao login
  }

  async function aoSair() {
    if (saindo) return;
    setSaindo(true);
    try {
      // Respostas não enviadas se perdem ao sair: pergunta ANTES, em linha. Sem pendentes (ou se não deu para ler o disco) sai direto.
      const pendentes = await pendentesDaConta();
      if (pendentes !== null && pendentes > 0) {
        setPergunta(pendentes);
        return;
      }
      await limparESair();
    } finally {
      setSaindo(false);
    }
  }

  async function sairEPerder() {
    if (saindo) return;
    setSaindo(true);
    try {
      await limparESair();
    } finally {
      setSaindo(false);
    }
  }

  return (
    <>
      <h1>{textos.painel.titulo(nome)}</h1>
      {ehAluno ? <ListaDeProvas /> : <p role="status">{textos.painel.soAlunos}</p>}
      {pergunta === null ? (
        <button type="button" onClick={() => void aoSair()} disabled={saindo}>
          {saindo ? textos.painel.saindo : textos.painel.sair}
        </button>
      ) : (
        <section aria-label={textos.painel.sairComPendentes.rotulo}>
          <p ref={perguntaRef} tabIndex={-1} role="alert">
            {textos.painel.sairComPendentes.pergunta(pergunta)}
          </p>
          <button type="button" onClick={() => setPergunta(null)} disabled={saindo}>
            {textos.painel.sairComPendentes.voltar}
          </button>{' '}
          <button type="button" onClick={() => void sairEPerder()} disabled={saindo}>
            {saindo ? textos.painel.saindo : textos.painel.sairComPendentes.sairEPerder}
          </button>
        </section>
      )}
    </>
  );
}
