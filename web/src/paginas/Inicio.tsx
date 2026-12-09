import { useQuery } from '@tanstack/react-query';
import { buscarTermosVigentes } from '../api/cliente';
import { ErroDaApi } from '../api/erro';
import { textos } from '../textos';
import { useTitulo } from '../useTitulo';

/** Só links http(s): o endereço vem da API, e `javascript:` nunca vira link. */
function urlSegura(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function textoDoErro(erro: unknown): string {
  if (erro instanceof ErroDaApi) {
    return (erro.codigo && textos.erros.porCodigo[erro.codigo]) || textos.erros.generico;
  }
  return textos.erros.deRede;
}

export function Inicio() {
  useTitulo(textos.inicio.titulo);
  const termos = useQuery({ queryKey: ['termos-vigentes'], queryFn: () => buscarTermosVigentes() });

  return (
    <>
      <h1 tabIndex={-1}>{textos.inicio.titulo}</h1>
      <p>{textos.inicio.introducao}</p>
      <section aria-labelledby="titulo-termos">
        <h2 id="titulo-termos">{textos.inicio.termosTitulo}</h2>
        {termos.isPending && <p role="status">{textos.inicio.termosCarregando}</p>}
        {termos.isError && (
          <div role="alert">
            <p>{textoDoErro(termos.error)}</p>
            <button type="button" onClick={() => void termos.refetch()}>
              {textos.inicio.termosTentarDeNovo}
            </button>
          </div>
        )}
        {termos.isSuccess && (
          <>
            <p>{textos.inicio.termosVersao(termos.data.versao)}</p>
            {urlSegura(termos.data.url) && (
              <p>
                <a href={termos.data.url} target="_blank" rel="noreferrer">
                  {textos.inicio.termosLink}
                </a>
              </p>
            )}
          </>
        )}
      </section>
    </>
  );
}
