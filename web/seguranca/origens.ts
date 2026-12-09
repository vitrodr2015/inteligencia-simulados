// Validação das origens que entram na CSP (D284). As duas variáveis de build são PÚBLICAS (valores de configuração, nunca segredo).
// Entrada inválida = erro com mensagem clara: o build FALHA em vez de gerar uma política frouxa.

export class ErroDeConfiguracaoDeSeguranca extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDeConfiguracaoDeSeguranca';
  }
}

const ROTULO = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const LOOPBACK = ['localhost', '127.0.0.1'];

/** `host` (nome DNS ou IPv4, sem curinga) e porta opcional; devolve a parte normalizada ou null se não serve. */
function lerHostEPorta(texto: string): { host: string; porta: number | null } | null {
  const minusculo = texto.toLowerCase();
  const partes = minusculo.split(':');
  if (partes.length > 2) return null; // IPv6 e coisas parecidas: não aceitas
  const [host, portaTexto] = partes as [string, string | undefined];
  if (host === '' || host.length > 253) return null;
  if (!host.split('.').every((rotulo) => rotulo.length <= 63 && ROTULO.test(rotulo))) return null;
  if (portaTexto === undefined) return { host, porta: null };
  if (!/^[0-9]{1,5}$/.test(portaTexto)) return null;
  const porta = Number(portaTexto);
  if (porta < 1 || porta > 65535) return null;
  return { host, porta };
}

function montarOrigem(esquema: 'http' | 'https', host: string, porta: number | null): string {
  const padrao = esquema === 'https' ? 443 : 80;
  return porta === null || porta === padrao
    ? `${esquema}://${host}`
    : `${esquema}://${host}:${porta}`;
}

/**
 * VITE_IMAGENS_ORIGENS: a mesma lista de `IMAGENS_HOSTS_PERMITIDOS` do backend (hosts, separados por vírgula), com `https://` opcional
 * antes de cada um. Só HTTPS. Sem curinga, sem caminho, sem usuário, sem item vazio. Vazio = nenhuma origem (a CSP fica só com 'self').
 * Devolve origens `https://host[:porta]`, em minúsculas, sem repetição, na ordem dada.
 */
export function lerOrigensDeImagem(texto: string | undefined): string[] {
  if (texto === undefined || texto.trim() === '') return [];
  const origens: string[] = [];
  for (const bruto of texto.split(',')) {
    const item = bruto.trim();
    const quem = `VITE_IMAGENS_ORIGENS: "${item}"`;
    if (item === '') throw new ErroDeConfiguracaoDeSeguranca(`${quem} é um item vazio na lista.`);
    if (item.includes('*')) {
      throw new ErroDeConfiguracaoDeSeguranca(`${quem} tem curinga; liste cada host exato.`);
    }
    if (/\s/.test(item)) {
      throw new ErroDeConfiguracaoDeSeguranca(`${quem} tem espaço no meio.`);
    }
    let semEsquema = item;
    if (/^https:\/\//i.test(item)) semEsquema = item.slice('https://'.length);
    else if (item.includes('://')) {
      throw new ErroDeConfiguracaoDeSeguranca(
        `${quem} não é aceito: as imagens de questão só vêm por https (D251).`,
      );
    }
    if (/[/?#@\\]/.test(semEsquema)) {
      throw new ErroDeConfiguracaoDeSeguranca(
        `${quem} deve ser só o host (e a porta, se houver): sem caminho, usuário, consulta nem barra.`,
      );
    }
    const lido = lerHostEPorta(semEsquema);
    if (lido === null) {
      throw new ErroDeConfiguracaoDeSeguranca(
        `${quem} não é um host válido (use host ou host:porta).`,
      );
    }
    const origem = montarOrigem('https', lido.host, lido.porta);
    if (!origens.includes(origem)) origens.push(origem);
  }
  return origens;
}

/**
 * VITE_API_BASE_URL: vazio = a API na mesma origem do app (a CSP usa só 'self'). Preenchida, é uma ORIGEM (`https://host[:porta]`, sem
 * caminho): `http` só para `localhost` e `127.0.0.1`. Devolve a origem normalizada, ou null quando vazia.
 */
export function lerOrigemDaApi(texto: string | undefined): string | null {
  if (texto === undefined || texto.trim() === '') return null;
  const valor = texto.trim();
  const quem = `VITE_API_BASE_URL: "${valor}"`;
  if (valor.includes('*') || /\s/.test(valor)) {
    throw new ErroDeConfiguracaoDeSeguranca(`${quem} não pode ter curinga nem espaço.`);
  }
  const achado = /^(https?):\/\/([^/?#@\\]+)$/i.exec(valor);
  if (achado === null) {
    throw new ErroDeConfiguracaoDeSeguranca(
      `${quem} deve ser uma origem (https://host[:porta]), sem caminho, barra no fim, consulta nem usuário.`,
    );
  }
  const esquema = (achado[1] as string).toLowerCase() as 'http' | 'https';
  const lido = lerHostEPorta(achado[2] as string);
  if (lido === null) {
    throw new ErroDeConfiguracaoDeSeguranca(`${quem} não tem um host válido.`);
  }
  if (esquema === 'http' && !LOOPBACK.includes(lido.host)) {
    throw new ErroDeConfiguracaoDeSeguranca(
      `${quem}: http só é aceito para localhost e 127.0.0.1; use https.`,
    );
  }
  return montarOrigem(esquema, lido.host, lido.porta);
}

/** O que a política precisa saber: as origens já validadas. */
export interface ConfiguracaoDeSeguranca {
  readonly imagens: readonly string[];
  readonly api: string | null;
}

/** Lê as duas variáveis (de `loadEnv` ou de `process.env`) e valida. Lança `ErroDeConfiguracaoDeSeguranca`. */
export function lerConfiguracaoDeSeguranca(
  env: Readonly<Record<string, string | undefined>>,
): ConfiguracaoDeSeguranca {
  return {
    imagens: lerOrigensDeImagem(env.VITE_IMAGENS_ORIGENS),
    api: lerOrigemDaApi(env.VITE_API_BASE_URL),
  };
}
