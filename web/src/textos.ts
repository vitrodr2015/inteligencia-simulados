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
  entrar: {
    titulo: 'Entrar',
    email: 'E-mail',
    senha: 'Senha',
    enviar: 'Entrar',
    enviando: 'Entrando…',
    semConta: 'Ainda não tem conta?',
    criarConta: 'Criar conta',
    cadastroConcluido: 'Cadastro feito! Agora entre com o seu e-mail e a sua senha.',
    credenciais: 'E-mail ou senha incorretos.',
    erroNoFormulario: 'Não foi possível entrar. Confira os campos indicados.',
    // Só os campos que o signin valida; a decisão é pelo NOME do campo, nunca pela mensagem do servidor.
    campos: {
      email: 'Informe o seu e-mail.',
      senha: 'Informe a sua senha.',
    } as Record<string, string>,
  },
  cadastro: {
    titulo: 'Criar conta',
    nome: 'Nome',
    email: 'E-mail',
    dataNascimento: 'Data de nascimento',
    senha: 'Senha',
    dicaNome: 'De 2 a 100 caracteres.',
    dicaEmail: 'Só letras sem acento, números e símbolos comuns.',
    dicaData: 'No formato dia/mês/ano, como no seu documento.',
    dicaSenha: 'De 8 a 72 caracteres.',
    termosTitulo: 'Termos de uso',
    termosCarregando: 'Carregando os termos de uso…',
    termosLink: 'Ler os termos de uso (abre em outra aba)',
    termosTentarDeNovo: 'Tentar de novo',
    aceite: (versao: string) => `Li e aceito os termos de uso (versão ${versao}).`,
    aceiteObrigatorio: 'Para criar a conta, aceite os termos de uso.',
    enviar: 'Criar conta',
    enviando: 'Criando a conta…',
    jaTemConta: 'Já tem conta?',
    entrar: 'Entrar',
    emailJaUsado: 'Já existe uma conta com este e-mail.',
    erroNoFormulario: 'Não foi possível criar a conta. Confira os campos indicados.',
    campos: {
      nome: 'Informe o seu nome, com 2 a 100 caracteres.',
      email: 'Informe um e-mail válido, só com caracteres sem acento.',
      dataNascimento: 'Informe uma data de nascimento válida, no passado.',
      senha: 'Informe uma senha de 8 a 72 caracteres.',
      aceiteTermosVersao: 'Os termos de uso mudaram. Leia a versão atual e aceite de novo.',
    } as Record<string, string>,
  },
  painel: {
    titulo: (nome: string) => `Olá, ${nome}`,
    sair: 'Sair',
    saindo: 'Saindo…',
    soAlunos: 'Este aplicativo é para alunos. Esta conta não tem provas para fazer aqui.',
  },
  provas: {
    titulo: 'Provas',
    carregando: 'Carregando as provas…',
    carregandoMais: 'Carregando mais provas…',
    vazio: 'Ainda não há provas publicadas.',
    total: (mostradas: number, total: number) =>
      `Mostrando ${mostradas} de ${total} ${total === 1 ? 'prova' : 'provas'}.`,
    carregarMais: 'Carregar mais',
    tentarDeNovo: 'Tentar de novo',
    iniciar: 'Iniciar',
    iniciando: 'Iniciando…',
    iniciarProva: (titulo: string) => `Iniciar a prova ${titulo}`,
    anoSemestre: (ano: number | null, semestre: number | null) =>
      [ano === null ? null : String(ano), semestre === null ? null : `${semestre}º semestre`]
        .filter((parte) => parte !== null)
        .join(', '),
    banca: (banca: string) => `Banca: ${banca}`,
    questoes: (n: number) => `${n} ${n === 1 ? 'questão' : 'questões'}`,
    duracao: (minutos: number) => `${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`,
    emAndamento: 'Você já tem uma tentativa em andamento nesta prova.',
    retomar: 'Retomar',
    indisponivel: 'Esta prova não está mais disponível. A lista foi atualizada.',
    semAcesso: 'Esta conta não pode iniciar esta prova.',
  },
  questao: {
    textoDeApoio: 'Texto de apoio',
    alternativas: 'Alternativas',
    rotuloDaAlternativa: (letra: string) => `${letra})`,
    imagem: {
      carregando: 'Carregando a imagem…',
      // Sem texto alternativo no contrato (bloqueio do beta, D251): rótulo genérico, nunca um alt vazio.
      semDescricao: (numero: number) => `Imagem da questão ${numero}; sem descrição disponível`,
      aviso: 'Esta imagem ainda não tem descrição para leitores de tela.',
      falhou:
        'Não foi possível carregar a imagem desta questão. Você ainda pode responder a questão.',
      tentarDeNovo: 'Tentar de novo',
      desistiu:
        'A imagem não carregou depois de várias tentativas. Você ainda pode responder a questão.',
      invalida:
        'A imagem desta questão não pode ser mostrada. Você ainda pode responder a questão.',
    },
  },
  tentativa: {
    titulo: 'Tentativa iniciada',
    id: (id: string) => `Código da tentativa: ${id}`,
    prazo: (quando: string) => `Prazo para terminar: ${quando}`,
    encerrada: 'Esta tentativa já terminou.',
    proximaFatia: 'A tela da prova chega na próxima versão.',
    carregando: 'Carregando a tentativa…',
    naoEncontrada: 'Não encontramos esta tentativa.',
    tentarDeNovo: 'Tentar de novo',
    voltar: 'Voltar para as provas',
  },
  sessao: {
    restaurando: 'Restaurando a sua sessão…',
    terminou: 'A sua sessão terminou. Entre de novo.',
    outraConta:
      'Outra conta entrou neste navegador, então a sua sessão foi encerrada. Entre de novo.',
    indisponivel: 'Não foi possível restaurar a sua sessão agora.',
    tentarDeNovo: 'Tentar de novo',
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
    limite: 'Muitas tentativas seguidas.',
    ocupado: 'O servidor está ocupado agora.',
    esperar: (segundos: number) => `Tente de novo em ${segundos} segundos.`,
    tenteDeNovo: 'Tente de novo em instantes.',
    deRede: 'Sem conexão com o servidor. Confira a internet e tente de novo.',
  },
} as const;
