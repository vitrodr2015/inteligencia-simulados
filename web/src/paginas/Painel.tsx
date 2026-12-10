import { useEffect, useRef, useState } from 'react';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { sairDaConta } from '../fila/sairDaConta';
import { ListaDeProvas } from '../provas/ListaDeProvas';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import { CartaoContinuar } from './CartaoContinuar';
import estilos from './Painel.module.css';
import { useProvaEmAndamento } from './useProvaEmAndamento';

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

  const emAndamento = useProvaEmAndamento(ehAluno);
  const primeiroNome = nome.trim().split(/\s+/)[0] ?? '';
  // No celular o sobrenome some da vista (o CSS o esconde); o nome do título continua completo.
  const saudacaoCurta = textos.painel.titulo(primeiroNome);
  const restoDaSaudacao = textos.painel.titulo(nome).slice(saudacaoCurta.length).trim();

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
    <div className={estilos.inicio}>
      <h1 tabIndex={-1} className={estilos.chamada}>
        {emAndamento ? (
          textos.painel.faltaPouco(primeiroNome)
        ) : (
          <>
            {saudacaoCurta} <span className={estilos.sobrenome}>{restoDaSaudacao}</span>
          </>
        )}
      </h1>
      {pergunta !== null && (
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
      {emAndamento && <CartaoContinuar prova={emAndamento} />}
      {ehAluno ? <ListaDeProvas /> : <p role="status">{textos.painel.soAlunos}</p>}
      {/* A conta: o círculo com a inicial abre o "Sair". */}
      <details className={estilos.conta}>
        <summary className={estilos.avatar} aria-label={textos.painel.suaConta}>
          <span aria-hidden="true">{primeiroNome.charAt(0).toUpperCase()}</span>
        </summary>
        {pergunta === null && (
          <button
            type="button"
            className={estilos.menuDaConta}
            onClick={() => void tentarSair(false)}
            disabled={saindo}
          >
            {saindo ? textos.painel.saindo : textos.painel.sair}
          </button>
        )}
      </details>
    </div>
  );
}
