import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { buscarTermosVigentes } from '../api/cliente';
import { ErroDaApi } from '../api/erro';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';
import estilos from './Acesso.module.css';
import { Campo } from './Campo';
import { Capa } from './Capa';
import { mensagemGeral } from './mensagens';

/** Só links http(s): o endereço vem da API, e `javascript:` nunca vira link. */
function urlSegura(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

// O nome do campo na API e o id do campo na tela.
const IDS_DOS_CAMPOS: Record<string, string> = {
  nome: 'nome',
  email: 'email',
  dataNascimento: 'dataNascimento',
  senha: 'senha',
  aceiteTermosVersao: 'aceite',
};
const ORDEM_DOS_CAMPOS = ['nome', 'email', 'dataNascimento', 'senha', 'aceite'];

export function Cadastrar() {
  useTitulo(textos.cadastro.titulo);
  const { cadastrar } = useAutenticacao();
  const navegar = useNavigate();
  const consultas = useQueryClient();
  const termos = useQuery({ queryKey: ['termos-vigentes'], queryFn: () => buscarTermosVigentes() });
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [senha, setSenha] = useState('');
  const [aceitou, setAceitou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [errosDeCampo, setErrosDeCampo] = useState<Record<string, string>>({});
  const trava = useRef(false);

  useEffect(() => {
    const primeiro = ORDEM_DOS_CAMPOS.find((id) => errosDeCampo[id]);
    if (primeiro) document.getElementById(primeiro)?.focus();
  }, [errosDeCampo]);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (trava.current) return;
    if (!termos.isSuccess) return; // sem os termos na tela não há versão para aceitar
    if (!aceitou) {
      setErroGeral(textos.cadastro.erroNoFormulario);
      setErrosDeCampo({ aceite: textos.cadastro.aceiteObrigatorio });
      return;
    }
    trava.current = true;
    setEnviando(true);
    setErroGeral(null);
    setErrosDeCampo({});
    const senhaEnviada = senha;
    setSenha(''); // a senha sai do estado já no envio
    try {
      await cadastrar({
        nome,
        email,
        dataNascimento,
        senha: senhaEnviada,
        // A versão que ESTÁ NA TELA, que o usuário viu ao aceitar (o servidor exige que seja a vigente).
        aceiteTermosVersao: termos.data.versao,
      });
      void navegar('/entrar', { replace: true, state: { cadastroConcluido: true } });
    } catch (erro) {
      if (erro instanceof ErroDaApi && erro.status === 400 && erro.campos.length > 0) {
        const mapa: Record<string, string> = {};
        for (const { campo } of erro.campos) {
          const id = IDS_DOS_CAMPOS[campo];
          if (id) mapa[id] = textos.cadastro.campos[campo] ?? textos.erros.generico;
        }
        setErrosDeCampo(mapa);
        setErroGeral(textos.cadastro.erroNoFormulario);
        // Se os termos mudaram desde que a tela abriu, busca a versão nova para o usuário ler e aceitar de novo.
        if (erro.campos.some((c) => c.campo === 'aceiteTermosVersao')) {
          setAceitou(false);
          void consultas.invalidateQueries({ queryKey: ['termos-vigentes'] });
        }
      } else if (erro instanceof ErroDaApi && erro.codigo === 'EMAIL_DUPLICADO') {
        setErrosDeCampo({ email: textos.cadastro.emailJaUsado });
        setErroGeral(textos.cadastro.erroNoFormulario);
      } else {
        setErroGeral(mensagemGeral(erro));
      }
    } finally {
      trava.current = false;
      setEnviando(false);
    }
  }

  return (
    <div className={estilos.tela}>
      <Capa />
      <h1 tabIndex={-1}>{textos.cadastro.titulo}</h1>
      <form onSubmit={(evento) => void enviar(evento)} noValidate>
        {erroGeral && <p role="alert">{erroGeral}</p>}
        <Campo
          id="nome"
          rotulo={textos.cadastro.nome}
          autoComplete="name"
          valor={nome}
          aoMudar={setNome}
          dica={textos.cadastro.dicaNome}
          erro={errosDeCampo.nome}
          desabilitado={enviando}
        />
        <Campo
          id="email"
          rotulo={textos.cadastro.email}
          tipo="email"
          autoComplete="username"
          valor={email}
          aoMudar={setEmail}
          dica={textos.cadastro.dicaEmail}
          erro={errosDeCampo.email}
          desabilitado={enviando}
        />
        <Campo
          id="dataNascimento"
          rotulo={textos.cadastro.dataNascimento}
          tipo="date"
          autoComplete="bday"
          valor={dataNascimento}
          aoMudar={setDataNascimento}
          dica={textos.cadastro.dicaData}
          erro={errosDeCampo.dataNascimento}
          desabilitado={enviando}
        />
        <Campo
          id="senha"
          rotulo={textos.cadastro.senha}
          tipo="password"
          autoComplete="new-password"
          valor={senha}
          aoMudar={setSenha}
          dica={textos.cadastro.dicaSenha}
          erro={errosDeCampo.senha}
          desabilitado={enviando}
        />

        <section aria-labelledby="titulo-termos-cadastro">
          <h2 id="titulo-termos-cadastro">{textos.cadastro.termosTitulo}</h2>
          {termos.isPending && <p role="status">{textos.cadastro.termosCarregando}</p>}
          {termos.isError && (
            <div role="alert">
              <p>{mensagemGeral(termos.error)}</p>
              <button type="button" onClick={() => void termos.refetch()}>
                {textos.cadastro.termosTentarDeNovo}
              </button>
            </div>
          )}
          {termos.isSuccess && (
            <>
              {urlSegura(termos.data.url) && (
                <p>
                  <a href={termos.data.url} target="_blank" rel="noreferrer">
                    {textos.cadastro.termosLink}
                  </a>
                </p>
              )}
              <div>
                <input
                  id="aceite"
                  name="aceite"
                  type="checkbox"
                  checked={aceitou}
                  onChange={(evento) => setAceitou(evento.target.checked)}
                  aria-invalid={errosDeCampo.aceite ? true : undefined}
                  aria-describedby={errosDeCampo.aceite ? 'aceite-erro' : undefined}
                  disabled={enviando}
                />
                <label htmlFor="aceite">{textos.cadastro.aceite(termos.data.versao)}</label>
                {errosDeCampo.aceite && <p id="aceite-erro">{errosDeCampo.aceite}</p>}
              </div>
            </>
          )}
        </section>

        <button type="submit" className="primario" disabled={enviando || !termos.isSuccess}>
          {enviando ? textos.cadastro.enviando : textos.cadastro.enviar}
        </button>
      </form>
      <p className={estilos.rodapeDoFormulario}>
        {textos.cadastro.jaTemConta} <Link to="/entrar">{textos.cadastro.entrar}</Link>
      </p>
    </div>
  );
}
