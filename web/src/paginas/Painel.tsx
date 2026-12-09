import { useEffect, useRef, useState } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { Link } from 'react-router';
import { sairDaConta } from '../fila/sairDaConta';
import { ListaDeProvas } from '../provas/ListaDeProvas';
import { rotaDoHistorico } from '../rotas';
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

  /** A decisão do logout (D274) é de `sairDaConta`: com pendentes e sem confirmação só PERGUNTA; senão apaga a fila e desloga. */
  async function tentarSair(confirmou: boolean) {
    if (saindo) return;
    setSaindo(true);
    try {
      const resultado = await sairDaConta({
        contarPendentes: pendentesDaConta,
        apagarFila: apagarFilaDaConta,
        sair, // o ouvinte do gerente leva ao login
        confirmou,
      });
      if (resultado.tipo === 'perguntar') setPergunta(resultado.pendentes);
    } finally {
      setSaindo(false);
    }
  }

  return (
    <>
      <h1 tabIndex={-1}>{textos.painel.titulo(nome)}</h1>
      {ehAluno && (
        <p>
          <Link to={rotaDoHistorico()}>{textos.historico.linkDoPainel}</Link>
        </p>
      )}
      {ehAluno ? <ListaDeProvas /> : <p role="status">{textos.painel.soAlunos}</p>}
      {pergunta === null ? (
        <button type="button" onClick={() => void tentarSair(false)} disabled={saindo}>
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
          <button type="button" onClick={() => void tentarSair(true)} disabled={saindo}>
            {saindo ? textos.painel.saindo : textos.painel.sairComPendentes.sairEPerder}
          </button>
        </section>
      )}
    </>
  );
}
