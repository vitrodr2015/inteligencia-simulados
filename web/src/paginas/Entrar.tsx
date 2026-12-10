import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { ErroDaApi } from '../api/erro';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import estilos from './Acesso.module.css';
import { Campo } from './Campo';
import { Capa } from './Capa';
import { mensagemGeral } from './mensagens';

const ORDEM_DOS_CAMPOS = ['email', 'senha'];

export function Entrar() {
  useTitulo(textos.entrar.titulo);
  const { estado, entrar } = useAutenticacao();
  const local = useLocation();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [errosDeCampo, setErrosDeCampo] = useState<Record<string, string>>({});
  const trava = useRef(false);

  // Depois de um envio recusado, o foco vai ao primeiro campo com erro (o leitor de tela lê o erro ligado a ele).
  useEffect(() => {
    const primeiro = ORDEM_DOS_CAMPOS.find((id) => errosDeCampo[id]);
    if (primeiro) document.getElementById(primeiro)?.focus();
  }, [errosDeCampo]);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (trava.current) return; // sem envio duplicado, mesmo com duplo clique
    trava.current = true;
    setEnviando(true);
    setErroGeral(null);
    setErrosDeCampo({});
    const emailEnviado = email;
    const senhaEnviada = senha;
    setSenha(''); // a senha sai do estado já no envio: sobra só na variável desta chamada
    try {
      await entrar(emailEnviado, senhaEnviada);
    } catch (erro) {
      if (erro instanceof ErroDaApi && erro.status === 400 && erro.campos.length > 0) {
        const mapa: Record<string, string> = {};
        for (const { campo } of erro.campos) {
          mapa[campo] = textos.entrar.campos[campo] ?? textos.erros.generico;
        }
        setErrosDeCampo(mapa);
        setErroGeral(textos.entrar.erroNoFormulario);
      } else if (erro instanceof ErroDaApi && erro.codigo === 'CREDENCIAIS_INVALIDAS') {
        // A MESMA mensagem para qualquer falha: não revela se o e-mail existe (contrato, D37 e signin).
        setErroGeral(textos.entrar.credenciais);
      } else {
        setErroGeral(mensagemGeral(erro));
      }
    } finally {
      trava.current = false;
      setEnviando(false);
    }
  }

  const cadastroConcluido =
    (local.state as { cadastroConcluido?: unknown } | null)?.cadastroConcluido === true;
  const sessaoTerminou = estado.status === 'anonimo' && estado.aviso === 'sessao-terminou';
  const outraConta = estado.status === 'anonimo' && estado.aviso === 'outra-conta';

  return (
    <div className={estilos.tela}>
      <Capa />
      <h1 tabIndex={-1} className={estilos.oculto}>
        {textos.entrar.titulo}
      </h1>
      {sessaoTerminou && <p role="status">{textos.sessao.terminou}</p>}
      {outraConta && <p role="status">{textos.sessao.outraConta}</p>}
      {cadastroConcluido && <p role="status">{textos.entrar.cadastroConcluido}</p>}
      <form onSubmit={(evento) => void enviar(evento)} noValidate>
        {erroGeral && <p role="alert">{erroGeral}</p>}
        <Campo
          id="email"
          rotulo={textos.entrar.email}
          tipo="email"
          autoComplete="username"
          valor={email}
          aoMudar={setEmail}
          erro={errosDeCampo.email}
          desabilitado={enviando}
        />
        <Campo
          id="senha"
          rotulo={textos.entrar.senha}
          tipo="password"
          autoComplete="current-password"
          valor={senha}
          aoMudar={setSenha}
          erro={errosDeCampo.senha}
          desabilitado={enviando}
        />
        <button type="submit" className="primario" disabled={enviando}>
          {enviando ? textos.entrar.enviando : textos.entrar.enviar}
        </button>
      </form>
      <p className={estilos.rodapeDoFormulario}>
        {textos.entrar.semConta} <Link to="/cadastro">{textos.entrar.criarConta}</Link>
      </p>
    </div>
  );
}
