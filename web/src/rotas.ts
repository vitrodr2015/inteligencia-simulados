// Os caminhos das TELAS do app (as URLs do navegador). Nenhuma tela escreve estes caminhos à mão. Este arquivo NÃO fala com o
// servidor: só monta texto. A guarda de regras confere que ele não tem chamada de rede nem importação do cliente.

export const rotaDasProvas = (): string => '/';

export const rotaDaProva = (tentativaId: string): string => `/tentativas/${tentativaId}`;

export const rotaDoResultado = (tentativaId: string): string =>
  `/tentativas/${tentativaId}/resultado`;

/** O modelo da rota do resultado para o roteador (react-router). */
export const modeloDaRotaDoResultado = 'tentativas/:id/resultado';
