// Todos os textos de interface em pt-BR ficam NESTE arquivo (regra 6 do front, sem i18n). Nenhum componente escreve texto solto.
import type { CodigoErro } from './api/erro';

export const textos = {
  app: {
    nome: 'Simulados ETEC',
    pularParaOConteudo: 'Pular para o conteúdo',
    rodape: 'Simulados online para quem vai fazer a prova da ETEC.',
  },
  inicio: {
    titulo: 'Bem-vindo aos Simulados ETEC',
    introducao: 'Treine com provas cronometradas e veja a nota e o gabarito no fim.',
    termosTitulo: 'Termos de uso',
    termosCarregando: 'Carregando os termos de uso…',
    termosVersao: (versao: string) => `Versão vigente dos termos: ${versao}`,
    termosLink: 'Ler os termos de uso',
    termosTentarDeNovo: 'Tentar de novo',
  },
  naoEncontrada: {
    titulo: 'Página não encontrada',
    explicacao: 'O endereço que você abriu não existe.',
    voltar: 'Voltar para o início',
  },
  erros: {
    // A decisão é sempre pelo código do ErrorResponse, nunca pela mensagem do servidor.
    porCodigo: {
      RECURSO_OCUPADO: 'O servidor está ocupado agora. Tente de novo em alguns segundos.',
      LIMITE_EXCEDIDO: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
      ERRO_INTERNO: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
    } as Partial<Record<CodigoErro, string>>,
    generico: 'Não foi possível concluir agora. Tente de novo em instantes.',
    deRede: 'Sem conexão com o servidor. Confira a internet e tente de novo.',
  },
} as const;
