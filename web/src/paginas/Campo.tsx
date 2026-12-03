interface Propriedades {
  id: string;
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
  autoComplete: string;
  tipo?: 'text' | 'email' | 'password' | 'date';
  dica?: string;
  erro?: string;
  desabilitado?: boolean;
}

/** Campo de formulário acessível: rótulo ligado ao campo, dica e erro ligados por aria-describedby, aria-invalid no erro. */
export function Campo({
  id,
  rotulo,
  valor,
  aoMudar,
  autoComplete,
  tipo = 'text',
  dica,
  erro,
  desabilitado,
}: Propriedades) {
  const idDica = `${id}-dica`;
  const idErro = `${id}-erro`;
  const descricao = [dica ? idDica : null, erro ? idErro : null].filter(Boolean).join(' ');

  return (
    <div>
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        name={id}
        type={tipo}
        value={valor}
        onChange={(evento) => aoMudar(evento.target.value)}
        autoComplete={autoComplete}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricao || undefined}
        disabled={desabilitado}
      />
      {dica && <p id={idDica}>{dica}</p>}
      {erro && <p id={idErro}>{erro}</p>}
    </div>
  );
}
