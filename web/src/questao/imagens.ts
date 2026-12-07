// Pré-carregamento das imagens da prova (D251). Fora do React para ser testado sem tela: a fila, o limite de paralelismo, as
// tentativas e a espera crescente moram aqui; o hook (useImagensDaProva) só liga isso ao React.

export type EstadoDaImagem =
  | { readonly tipo: 'carregando' }
  | { readonly tipo: 'ok' }
  | {
      readonly tipo: 'falhou';
      readonly tentativasFeitas: number;
      readonly podeTentarDeNovo: boolean;
    }
  | { readonly tipo: 'invalida' };

/** O que o carregador precisa de uma imagem. O jsdom não carrega imagens, então os testes trocam isto por uma classe controlável. */
export interface ImagemCarregavel {
  onload: ((evento: unknown) => void) | null;
  onerror: ((evento: unknown) => void) | null;
  referrerPolicy: string;
  decoding: string;
  src: string;
}

export interface OpcoesDoCarregador {
  criarImagem?: () => ImagemCarregavel;
  maximoEmParalelo?: number;
  /** A espera antes da n-ésima nova tentativa é esperaBaseMs * 2^(n-1). */
  esperaBaseMs?: number;
  maximoDeNovasTentativas?: number;
}

export const MAXIMO_EM_PARALELO = 3;
export const MAXIMO_DE_NOVAS_TENTATIVAS = 3;
export const ESPERA_BASE_MS = 1000;

/**
 * A URL só é usada se for válida, `https:` e sem usuário nem senha. A lista de hosts permitidos NÃO é repetida aqui (Q5): a
 * validação é do servidor (D36, D46) e a defesa em profundidade é a CSP `img-src` da fatia 7.
 */
export function ehUrlDeImagemValida(url: string): boolean {
  try {
    const endereco = new URL(url);
    return endereco.protocol === 'https:' && endereco.username === '' && endereco.password === '';
  } catch {
    return false;
  }
}

interface Registro {
  estado: EstadoDaImagem;
  novasTentativas: number;
}

export function criarCarregadorDeImagens(opcoes: OpcoesDoCarregador = {}) {
  const criarImagem = opcoes.criarImagem ?? (() => new Image());
  const maximoEmParalelo = opcoes.maximoEmParalelo ?? MAXIMO_EM_PARALELO;
  const esperaBase = opcoes.esperaBaseMs ?? ESPERA_BASE_MS;
  const maximoDeNovas = opcoes.maximoDeNovasTentativas ?? MAXIMO_DE_NOVAS_TENTATIVAS;

  const registros = new Map<string, Registro>();
  const fila: string[] = [];
  const temporizadores = new Set<ReturnType<typeof setTimeout>>();
  const ouvintes = new Set<() => void>();
  let emVoo = 0;
  let versao = 0;
  let geracao = 0; // descartar() invalida tudo o que ainda estava a caminho

  function avisar() {
    versao += 1;
    for (const ouvinte of ouvintes) ouvinte();
  }

  function bombear() {
    while (emVoo < maximoEmParalelo && fila.length > 0) {
      const url = fila.shift() as string;
      const minhaGeracao = geracao;
      emVoo += 1;
      const imagem = criarImagem();
      const terminar = (deu: boolean) => {
        if (minhaGeracao !== geracao) return;
        imagem.onload = null;
        imagem.onerror = null;
        emVoo -= 1;
        const registro = registros.get(url);
        if (registro !== undefined) {
          registro.estado = deu
            ? { tipo: 'ok' }
            : {
                tipo: 'falhou',
                tentativasFeitas: registro.novasTentativas,
                podeTentarDeNovo: registro.novasTentativas < maximoDeNovas,
              };
        }
        avisar();
        bombear();
      };
      imagem.referrerPolicy = 'no-referrer';
      imagem.decoding = 'async';
      imagem.onload = () => terminar(true);
      imagem.onerror = () => terminar(false);
      imagem.src = url;
    }
  }

  return {
    /** Começa a carregar (uma vez por URL). Nunca bloqueia nada: só atualiza o estado dessa imagem. */
    carregar(url: string) {
      if (registros.has(url)) return;
      if (!ehUrlDeImagemValida(url)) {
        registros.set(url, { estado: { tipo: 'invalida' }, novasTentativas: 0 });
        avisar();
        return;
      }
      registros.set(url, { estado: { tipo: 'carregando' }, novasTentativas: 0 });
      fila.push(url);
      avisar();
      bombear();
    },

    /** "Tentar de novo": até `maximoDeNovasTentativas` vezes, com espera crescente; durante a espera a imagem fica "carregando". */
    tentarDeNovo(url: string) {
      const registro = registros.get(url);
      if (registro?.estado.tipo !== 'falhou' || !registro.estado.podeTentarDeNovo) return;
      registro.novasTentativas += 1;
      registro.estado = { tipo: 'carregando' };
      avisar();
      const espera = esperaBase * 2 ** (registro.novasTentativas - 1);
      const minhaGeracao = geracao;
      const temporizador = setTimeout(() => {
        temporizadores.delete(temporizador);
        if (minhaGeracao !== geracao) return;
        fila.push(url);
        bombear();
      }, espera);
      temporizadores.add(temporizador);
    },

    estadoDe(url: string): EstadoDaImagem {
      if (!ehUrlDeImagemValida(url)) return { tipo: 'invalida' };
      return registros.get(url)?.estado ?? { tipo: 'carregando' };
    },

    /** Para o useSyncExternalStore. */
    obterVersao: () => versao,
    assinar(ouvinte: () => void) {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },

    /** Solta tudo (a tela saiu): o que ainda estava a caminho deixa de valer. */
    descartar() {
      geracao += 1;
      for (const temporizador of temporizadores) clearTimeout(temporizador);
      temporizadores.clear();
      registros.clear();
      fila.length = 0;
      emVoo = 0;
    },
  };
}

export type CarregadorDeImagens = ReturnType<typeof criarCarregadorDeImagens>;
