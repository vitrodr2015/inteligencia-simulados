import { ErroDaApi } from '../api/erro';
import { textos } from '../textos';

function comEspera(inicio: string, segundos: number | null): string {
  return segundos === null
    ? `${inicio} ${textos.erros.tenteDeNovo}`
    : `${inicio} ${textos.erros.esperar(segundos)}`;
}

/**
 * Mensagem para um erro que não é de campo. A decisão é pelo `status` e pelo `codigo` (nunca pela mensagem do servidor):
 * 429 e 503 dizem quanto esperar quando o Retry-After veio; qualquer erro que não seja da API é falha de rede.
 */
export function mensagemGeral(erro: unknown): string {
  if (erro instanceof ErroDaApi) {
    if (erro.status === 429) return comEspera(textos.erros.limite, erro.esperarSegundos);
    if (erro.status === 503) return comEspera(textos.erros.ocupado, erro.esperarSegundos);
    return (erro.codigo && textos.erros.porCodigo[erro.codigo]) || textos.erros.generico;
  }
  return textos.erros.deRede;
}
