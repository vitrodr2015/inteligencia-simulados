// Os caminhos das TELAS do app (as URLs do navegador). Nenhuma tela escreve estes caminhos à mão. Este arquivo NÃO fala com o
// servidor: só monta texto. A guarda de regras confere que ele não tem chamada de rede nem importação do cliente.

export const rotaDasProvas = (): string => '/';

export const rotaDaProva = (tentativaId: string): string => `/tentativas/${tentativaId}`;

/** A rota é da prova (a tela da prova e a tela final)? `/tentativas/:id`, sem o `/resultado`. Só olha o texto do caminho. */
export const ehRotaDaProva = (caminho: string): boolean => /^\/tentativas\/[^/]+\/?$/.test(caminho);

export const rotaDoResultado = (tentativaId: string): string =>
  `/tentativas/${tentativaId}/resultado`;

/** O modelo da rota do resultado para o roteador (react-router). */
export const modeloDaRotaDoResultado = 'tentativas/:id/resultado';

export const rotaDoHistorico = (): string => '/historico';

/** O modelo da rota do histórico para o roteador (react-router). */
export const modeloDaRotaDoHistorico = 'historico';

/** O que a tela do histórico manda no `state` do link, para o resultado oferecer "Voltar para o histórico". */
export const ESTADO_VINDO_DO_HISTORICO = { de: 'historico' } as const;
