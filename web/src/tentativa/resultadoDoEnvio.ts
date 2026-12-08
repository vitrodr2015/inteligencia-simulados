import { ErroDaApi } from '../api/erro';

// O ÚNICO lugar que lê `status` e `codigo` de uma resposta de PUT de resposta (D254 e D255). Função pura: recebe o que o envio
// devolveu (a resposta salva) ou o erro que ele lançou e devolve o que a fila deve fazer. Decide sempre pelo `codigo` (e pela
// classe do status), nunca pela mensagem do servidor.

export type MotivoDeEncerramento = 'FINALIZADA' | 'EXPIRADA';

export type ResultadoDoEnvio =
  /** 200. NÃO leva o que o servidor devolveu: a saída é igual para certa e errada (D205) e nunca é mostrada como correção. */
  | { readonly tipo: 'salva' }
  /** 409 `TENTATIVA_ENCERRADA` (D202): `motivo` vem de `detalhes.motivo`, ou null se não veio um dos dois valores. */
  | { readonly tipo: 'encerrada'; readonly motivo: MotivoDeEncerramento | null }
  /** Vale tentar de novo: rede, 5xx, 429 e 503. `segundos` é o Retry-After, quando veio. */
  | {
      readonly tipo: 'tentarDepois';
      readonly segundos: number | null;
      readonly motivo: 'rede' | 'servidor' | 'limite' | 'ocupado';
    }
  /** 400 e qualquer outro 4xx inesperado: defeito do cliente. Não adianta repetir. */
  | { readonly tipo: 'rejeitada'; readonly codigo: string | null }
  /** 404 `QUESTAO_NAO_ENCONTRADA`: a questão não é desta tentativa. */
  | { readonly tipo: 'questaoDesconhecida' }
  /** 404 `TENTATIVA_NAO_ENCONTRADA`: inexistente ou de outro aluno (D195). */
  | { readonly tipo: 'tentativaDesconhecida' }
  /** 403: o papel desta conta não pode responder. */
  | { readonly tipo: 'semPermissao' }
  /** 401 que sobrou depois de o middleware (D242) renovar e repetir: a sessão acabou; o gerente avisa por `aoEncerrar`. */
  | { readonly tipo: 'semSessao' };

function motivoDoDetalhe(erro: ErroDaApi): MotivoDeEncerramento | null {
  const motivo = erro.detalhes.motivo;
  return motivo === 'FINALIZADA' || motivo === 'EXPIRADA' ? motivo : null;
}

function doErro(erro: ErroDaApi): ResultadoDoEnvio {
  const { status, codigo } = erro;
  if (status === 409) {
    return codigo === 'TENTATIVA_ENCERRADA'
      ? { tipo: 'encerrada', motivo: motivoDoDetalhe(erro) }
      : { tipo: 'rejeitada', codigo };
  }
  if (status === 404) {
    if (codigo === 'QUESTAO_NAO_ENCONTRADA') return { tipo: 'questaoDesconhecida' };
    if (codigo === 'TENTATIVA_NAO_ENCONTRADA') return { tipo: 'tentativaDesconhecida' };
    return { tipo: 'rejeitada', codigo };
  }
  if (status === 401) return { tipo: 'semSessao' };
  if (status === 403) return { tipo: 'semPermissao' };
  if (status === 429)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'limite' };
  if (status === 503)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'ocupado' };
  if (status >= 500)
    return { tipo: 'tentarDepois', segundos: erro.esperarSegundos, motivo: 'servidor' };
  return { tipo: 'rejeitada', codigo };
}

function pareceRespostaSalva(entrada: unknown): boolean {
  return (
    typeof entrada === 'object' &&
    entrada !== null &&
    typeof (entrada as { questaoId?: unknown }).questaoId === 'string' &&
    'alternativa' in entrada
  );
}

/** `entrada` é a resposta salva (200) ou o que o envio lançou. Tudo que não é da API (falha de rede, tempo esgotado) é rede. */
export function resultadoDoEnvio(entrada: unknown): ResultadoDoEnvio {
  if (entrada instanceof ErroDaApi) return doErro(entrada);
  if (pareceRespostaSalva(entrada)) return { tipo: 'salva' };
  return { tipo: 'tentarDepois', segundos: null, motivo: 'rede' };
}
