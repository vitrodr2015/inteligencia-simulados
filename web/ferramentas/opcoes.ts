// A linha de comando do `ver-o-app` (D289): `subir` (padrão) ou `parar`, com `--tentativas=N` (0 a 60), `--porta-api=P` e `--porta-app=P`.

export class ErroDeUso extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDeUso';
  }
}

export interface Opcoes {
  readonly comando: 'subir' | 'parar';
  /** Quantas tentativas FINALIZADAS o aluno de teste ganha (para exercitar o "Carregar mais" do histórico). */
  readonly tentativas: number;
  readonly portaApi: number;
  readonly portaApp: number;
}

export const MAXIMO_DE_TENTATIVAS = 60;
export const PORTA_PADRAO_DA_API = 8099;
export const PORTA_PADRAO_DO_APP = 4173;

function inteiro(nome: string, texto: string, minimo: number, maximo: number): number {
  if (!/^[0-9]{1,5}$/.test(texto) || (texto.length > 1 && texto.startsWith('0'))) {
    throw new ErroDeUso(`${nome} precisa ser um número inteiro (recebi "${texto}").`);
  }
  const valor = Number(texto);
  if (valor < minimo || valor > maximo) {
    throw new ErroDeUso(`${nome} precisa estar entre ${minimo} e ${maximo} (recebi ${valor}).`);
  }
  return valor;
}

export function lerOpcoes(argumentos: readonly string[]): Opcoes {
  let comando: Opcoes['comando'] = 'subir';
  let tentativas = 0;
  let portaApi = PORTA_PADRAO_DA_API;
  let portaApp = PORTA_PADRAO_DO_APP;
  for (const argumento of argumentos) {
    if (argumento === 'subir' || argumento === 'parar') comando = argumento;
    else if (argumento.startsWith('--tentativas=')) {
      tentativas = inteiro(
        '--tentativas',
        argumento.slice('--tentativas='.length),
        0,
        MAXIMO_DE_TENTATIVAS,
      );
    } else if (argumento.startsWith('--porta-api=')) {
      portaApi = inteiro('--porta-api', argumento.slice('--porta-api='.length), 1024, 65535);
    } else if (argumento.startsWith('--porta-app=')) {
      portaApp = inteiro('--porta-app', argumento.slice('--porta-app='.length), 1024, 65535);
    } else {
      throw new ErroDeUso(
        `Opção desconhecida: "${argumento}". Use subir, parar, --tentativas=N, --porta-api=P ou --porta-app=P.`,
      );
    }
  }
  if (portaApi === portaApp)
    throw new ErroDeUso('A porta da API e a do app precisam ser diferentes.');
  return { comando, tentativas, portaApi, portaApp };
}
