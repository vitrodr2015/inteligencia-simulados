// Todos os textos de interface em pt-BR ficam NESTE arquivo (regra 6 do front, sem i18n). Nenhum componente escreve texto solto.
import type { CodigoErro } from './api/erro';

export const textos = {
  app: {
    nome: 'gabarita',
    provas: 'Provas',
    // O lema das telas de entrada; a última palavra sai em destaque.
    lema: ['Marque.', 'Confira.', 'Gabarite.'] as const,
    pularParaOConteudo: 'Pular para o conteúdo',
    rodape: 'Simulados online para quem vai fazer a prova da ETEC.',
  },
  inicio: {
    titulo: 'Bem-vindo ao gabarita',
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
    semConta: 'Primeira vez?',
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
    faltaPouco: (nome: string) => `${nome}, falta pouco para terminar.`,
    suaConta: 'Sua conta',
    emAndamento: 'Prova em andamento',
    minutos: (n: number) => `${n} min`,
    respondidas: (feitas: number, total: number) => `${feitas} de ${total} respondidas`,
    continuarDaQuestao: (numero: number) => `Continuar da questão ${numero}`,
    continuarAProva: 'Continuar a prova',
    sair: 'Sair',
    saindo: 'Saindo…',
    // A pergunta do logout com respostas ainda não enviadas (D274).
    sairComPendentes: {
      rotulo: 'Respostas ainda não enviadas',
      pergunta: (n: number) =>
        n === 1
          ? 'Você tem 1 resposta ainda não enviada. Se sair agora, ela será perdida.'
          : `Você tem ${n} respostas ainda não enviadas. Se sair agora, elas serão perdidas.`,
      voltar: 'Voltar',
      sairEPerder: 'Sair e perder as respostas',
    },
    soAlunos: 'Este aplicativo é para alunos. Esta conta não tem provas para fazer aqui.',
  },
  provas: {
    canhoto: (n: number) => (n === 1 ? 'questão' : 'questões'),
    titulo: 'Nova prova',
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
    tentativaSumiu: 'Não encontramos a tentativa que você estava fazendo.',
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
  // O resultado com gabarito e explicação (fatia 6a, D277 a D281).
  resultado: {
    mandouBem: (nome: string) => `Mandou bem, ${nome}!`,
    continue: (nome: string) => `Continue treinando, ${nome}!`,
    voltarCurto: 'Voltar',
    contagem: (certas: string, erradas: string, emBranco: string) =>
      `${certas} ${certas === '1' ? 'certa' : 'certas'} · ${erradas} ${erradas === '1' ? 'errada' : 'erradas'} · ${emBranco} em branco`,
    verAsQuestoes: (n: number) => (n === 1 ? 'Ver a questão' : `Ver todas as ${n} questões`),
    paraRevisar: {
      titulo: 'Para revisar',
      seta: '›',
      questao: (numero: number) => `Questão ${numero}`,
      errada: (marcada: string, certa: string) => `✕ Você marcou ${marcada}, era ${certa}`,
      emBranco: (certa: string) => `– Em branco, era ${certa}`,
    },
    titulo: 'Resultado',
    carregando: 'Carregando o resultado…',
    verResultado: 'Ver resultado',
    voltarParaAProva: 'Voltar para a prova',
    voltarParaAsProvas: 'Voltar para as provas',
    tentarDeNovo: 'Tentar de novo',
    ainda: 'Esta prova ainda não terminou.',
    naoEncontrado: 'Não encontramos este resultado.',
    semPermissao: 'Esta conta não pode ver resultados.',
    ocupado: 'O servidor está ocupado. Tente de novo em instantes.',
    ocupadoComEspera: (segundos: number) =>
      `O servidor está ocupado. Tente de novo daqui a ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}.`,
    falhou: 'Não foi possível carregar o resultado.',
    situacaoFinalizada: 'Prova enviada',
    situacaoExpirada: 'O tempo acabou',
    revisao: 'Revisão das questões',
    filtro: {
      legenda: 'Quais questões mostrar',
      todas: 'Todas',
      erradas: 'Só as que errei ou deixei em branco',
      mostrando: (quantas: number, total: number) =>
        `Mostrando ${quantas} de ${total} ${total === 1 ? 'questão' : 'questões'}.`,
      nenhuma: 'Você não errou nem deixou nada em branco.',
      verTodas: 'Ver todas',
    },
    mapa: {
      resumo: 'Mapa de questões',
      nome: 'Mapa de questões do resultado',
      legenda: '✓ certa · ✗ errada · ○ em branco · ? indisponível',
      nomeDoItem: (numero: number, estado: string) => `Questão ${numero}, ${estado}`,
    },
    estado: {
      certa: '✓ Você acertou',
      errada: '✗ Você errou',
      emBranco: '○ Você deixou em branco',
      indisponivel: 'Resultado desta questão indisponível',
    },
    estadoNoMapa: {
      certa: 'certa',
      errada: 'errada',
      emBranco: 'em branco',
      indisponivel: 'indisponível',
    },
    simboloNoMapa: { certa: '✓', errada: '✗', emBranco: '○', indisponivel: '?' },
    alternativa: {
      certa: '✓ Resposta certa',
      suaCerta: '✓ Sua resposta (certa)',
      suaErrada: '✗ Sua resposta (errada)',
    },
    explicacao: 'Explicação',
    semExplicacao: 'Esta questão não tem explicação.',
    divergencia: 'Alguns resultados não puderam ser ligados às questões da prova.',
    tituloDaQuestao: (numero: number, total: number) => `Questão ${numero} de ${total}`,
    anterior: 'Anterior',
    proxima: 'Próxima',
    verMeuHistorico: 'Ver meu histórico',
    voltarParaOHistorico: 'Voltar para o histórico',
  },
  pwa: {
    atualizacao: {
      texto: 'Há uma nova versão do gabarita.',
      atualizar: 'Atualizar agora',
      depois: 'Depois',
      agoraNao:
        'Agora não é possível atualizar: há uma prova em andamento ou respostas ainda não enviadas. Tente de novo quando terminar.',
    },
    conexao: {
      fora: 'Você está sem conexão.',
      foraNaProva:
        'Você está sem conexão. Continue respondendo; enviaremos suas respostas quando a conexão voltar.',
    },
  },
  historico: {
    titulo: 'Meu histórico',
    linkDoCabecalho: 'Histórico',
    linkDoPainel: 'Ver meu histórico',
    navegacao: 'Principal',
    carregando: 'Carregando seu histórico…',
    vazio: 'Você ainda não fez nenhuma prova.',
    verAsProvas: 'Ver as provas',
    semPermissao: 'Esta conta não tem histórico de provas.',
    falhou: 'Não foi possível carregar o histórico.',
    ocupado: 'O servidor está ocupado. Tente de novo em instantes.',
    ocupadoComEspera: (segundos: number) =>
      `O servidor está ocupado. Tente de novo daqui a ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}.`,
    tentarDeNovo: 'Tentar de novo',
    carregarMais: 'Carregar mais',
    carregandoMais: 'Carregando…',
    mostrando: (mostradas: number, total: number) =>
      `Mostrando ${mostradas} de ${total} ${total === 1 ? 'tentativa' : 'tentativas'}.`,
    ocultadas: (n: number) =>
      n === 1
        ? '1 tentativa não pôde ser mostrada porque veio com dados inválidos.'
        : `${n} tentativas não puderam ser mostradas porque vieram com dados inválidos.`,
    iniciadaEm: (data: string) => `Iniciada em ${data}`,
    status: {
      EM_ANDAMENTO: '◔ Em andamento',
      FINALIZADA: '✓ Finalizada',
      EXPIRADA: '⌛ Expirada',
    },
    nota: (acertos: number, total: number) =>
      `Nota: ${acertos} de ${total} ${total === 1 ? 'questão' : 'questões'}`,
    notaIndisponivel: 'Nota indisponível',
    retomar: 'Retomar',
    verResultado: 'Ver resultado',
    retomarProva: (titulo: string) => `Retomar: ${titulo}`,
    verResultadoDaProva: (titulo: string) => `Ver resultado: ${titulo}`,
  },
  tentativa: {
    titulo: 'Prova',
    carregando: 'Carregando a prova…',
    naoEncontrada: 'Não encontramos esta tentativa.',
    tentarDeNovo: 'Tentar de novo',
    voltar: 'Voltar para as provas',
    encerrada: 'Esta tentativa já terminou.',
    tempoEsgotado: 'O tempo desta tentativa acabou. Só contam as respostas que chegaram a tempo.',
    semQuestoes: 'Esta tentativa não tem questões.',
    erroAoAtualizar: 'Não foi possível conferir as suas respostas com o servidor agora.',
    questaoSumiu: 'Esta questão não faz mais parte desta tentativa.',
    progresso: (numero: number, total: number) => `${numero} de ${total}`,
    tituloDaQuestao: (numero: number, total: number) => `Questão ${numero} de ${total}`,
    anterior: 'Anterior',
    proxima: 'Próxima questão',
    sairDaProva: 'Sair da prova',
    voltarCurto: 'Sair',
    mapaCurto: 'Mapa',
    navegacao: 'Navegação entre as questões',
    mapaNome: 'Mapa de questões',
    mapaResumo: (respondidas: number, total: number) =>
      `Mapa (${respondidas} de ${total} respondidas)`,
    legenda:
      '✓ respondida · ○ sem resposta · … enviando · ! erro no envio · ✗ não contada · ⚑ marcada para revisar',
    marcarRevisar: 'Marcar para revisar',
    desmarcarRevisar: 'Tirar a marca de revisão',
    etiquetaRevisar: 'Revisar',
    tentarAgora: 'Tentar agora',
    contador: {
      rotulo: 'Tempo restante',
      semMedida: '--:--',
      faltamCinco: 'Faltam menos de 5 minutos',
      faltaUm: 'Falta menos de 1 minuto',
      simboloDeAlerta: '⚠',
      ouvir: 'Ouvir o tempo restante',
      restam: (segundos: number): string => {
        const minutos = Math.floor(segundos / 60);
        const resto = segundos % 60;
        const m = `${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
        const s = `${resto} ${resto === 1 ? 'segundo' : 'segundos'}`;
        return minutos === 0 ? `Restam ${s}.` : `Restam ${m} e ${s}.`;
      },
    },
    anuncio: {
      600: 'Restam 10 minutos.',
      300: 'Restam 5 minutos.',
      60: 'Resta 1 minuto.',
      30: 'Restam 30 segundos.',
      0: 'O tempo acabou.',
    } as Record<number, string>,
    fim: {
      conferindo: 'Conferindo o tempo…',
      ajustou: 'Ajustamos o relógio com o servidor.',
      enviando: 'O tempo acabou. Enviando sua prova…',
      enviandoDoAluno: 'Enviando sua prova…',
      terminouDoAluno:
        'Sua prova foi enviada. As respostas que o servidor não confirmou podem não ter sido contadas; elas aparecem marcadas.',
      terminou:
        'O tempo acabou. As respostas que o servidor não confirmou podem não ter sido contadas; elas aparecem marcadas.',
      falhou:
        'Não foi possível enviar a sua prova agora. As respostas que o servidor já confirmou valem; as outras podem não ser contadas.',
      falhouSemTentativa: 'Não encontramos esta tentativa para enviar a prova.',
      falhouSemPermissao: 'Esta conta não pode enviar esta prova.',
      tentarDeNovo: 'Tentar de novo',
    },
    /** "2", "2 e 5", "2, 5 e 7". */
    lista: (itens: readonly (string | number)[]): string =>
      itens.length <= 1
        ? itens.join('')
        : `${itens.slice(0, -1).join(', ')} e ${String(itens[itens.length - 1])}`,
    /** Número como a API entrega, em pt-BR, no máximo 2 casas decimais. */
    numero: (valor: number): string =>
      new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(valor),
    // UMA aba por prova (fatia 5b, D270).
    outraAba: {
      titulo: 'Prova aberta em outra aba',
      aviso: 'Esta prova já está aberta em outra aba ou janela. Feche a outra para continuar aqui.',
      assumiu: 'Esta aba assumiu a prova',
    },
    // As respostas que não foram enviadas a tempo (D273): números das questões em ordem crescente.
    naoEnviadas: (numeros: readonly number[]): string =>
      numeros.length === 1
        ? `1 resposta não foi enviada a tempo e não foi contada (questão ${String(numeros[0])}).`
        : `${numeros.length} respostas não foram enviadas a tempo e não foram contadas (questões ${
            numeros.length <= 1
              ? numeros.join('')
              : `${numeros.slice(0, -1).join(', ')} e ${String(numeros[numeros.length - 1])}`
          }).`,
    // O armazenamento em disco da fila (fatia 5a, D275).
    armazenamento: {
      falhou: 'As respostas não ficarão guardadas se você fechar esta página.',
      bloqueado: 'Feche as outras abas do gabarita para continuar.',
    },
    // A confirmação em linha de "Finalizar prova" (D264, D265).
    finalizar: {
      botao: 'Finalizar prova',
      titulo: 'Finalizar a prova?',
      aviso: 'Depois de finalizar, você não poderá mais mudar as respostas.',
      emBranco: (n: number) =>
        n === 0
          ? 'Nenhuma questão em branco.'
          : `${n} ${n === 1 ? 'questão em branco' : 'questões em branco'}.`,
      marcadas: (n: number) =>
        n === 0
          ? 'Nenhuma questão marcada para revisar.'
          : `${n} ${n === 1 ? 'questão marcada' : 'questões marcadas'} para revisar.`,
      naoConfirmadas: (n: number) =>
        `${n} ${n === 1 ? 'resposta ainda não foi confirmada' : 'respostas ainda não foram confirmadas'} pelo servidor. ` +
        `Vamos tentar enviá-${n === 1 ? 'la' : 'las'} ao finalizar, mas ${n === 1 ? 'se ela não chegar' : 'as que não chegarem'} podem não ser contadas.`,
      conferindo: 'Conferindo as suas respostas com o servidor…',
      naoConferiu: 'Não foi possível conferir com o servidor agora. Você ainda pode finalizar.',
      diferenca: (numeros: string, quantas: number) =>
        `O servidor tem ${quantas === 1 ? 'uma resposta diferente' : 'respostas diferentes'} da que aparece aqui, ` +
        `${quantas === 1 ? 'na questão' : 'nas questões'} ${numeros}. Isso pode acontecer se a prova foi usada em outra aba ou em outro aparelho.`,
      verSalvo: 'Ver o que está salvo',
      finalizarMesmoAssim: 'Finalizar mesmo assim',
      confirmar: 'Confirmar e finalizar',
      voltarAProva: 'Voltar à prova',
    },
    // A tela final (D263): nota e total como a API entrega, sem calcular nada nem inventar escala.
    final: {
      tituloFinalizada: 'Prova enviada',
      tituloExpirada: 'O tempo acabou',
      fraseExpirada: 'A nota considera só as respostas que o servidor confirmou a tempo.',
      semNota: 'Não conseguimos mostrar a nota agora.',
      nota: (valor: string) => `Nota: ${valor}`,
      total: (valor: string) => `Total de questões: ${valor}`,
      contagem: (acertos: string, erros: string, emBranco: string) =>
        `Acertos: ${acertos} · Erros: ${erros} · Em branco: ${emBranco}`,
      naoContadas: (n: number, numeros: string) =>
        `${n} ${n === 1 ? 'resposta não foi contada' : 'respostas não foram contadas'} ` +
        `(${n === 1 ? 'questão' : 'questões'} ${numeros}).`,
    },
    semConexao: (n: number) =>
      `Sem conexão: ${n} ${n === 1 ? 'resposta aguarda' : 'respostas aguardam'} envio.`,
    estado: {
      vazia: 'Sem resposta',
      pendente: 'Aguardando envio…',
      enviando: 'Enviando…',
      salva: 'Resposta salva',
      salvaEmBranco: 'Deixada em branco (salva)',
      naoContadaDoTempo: 'Não foi contada: chegou depois do tempo.',
      naoContadaEncerrada: 'Não foi contada: a tentativa já tinha terminado.',
      reenviando: (segundos: number | null) =>
        segundos === null ? 'Reenviando…' : `Reenviando… (em ${segundos} s)`,
      limite: (segundos: number | null): string =>
        segundos === null
          ? `${textos.erros.limite} ${textos.erros.tenteDeNovo}`
          : `${textos.erros.limite} ${textos.erros.esperar(segundos)} Reenviando sozinho.`,
      ocupado: (segundos: number | null): string =>
        segundos === null
          ? `${textos.erros.ocupado} ${textos.erros.tenteDeNovo}`
          : `${textos.erros.ocupado} ${textos.erros.esperar(segundos)} Reenviando sozinho.`,
      rejeitada: 'Não foi possível salvar esta resposta (defeito do aplicativo). Tente de novo.',
      permissao: 'Esta conta não pode responder nesta tentativa.',
      sessao: 'A sua sessão terminou. Entre de novo.',
      questao: 'Esta questão não faz mais parte desta tentativa.',
    },
    nomeNoMapa: {
      vazia: 'sem resposta',
      pendente: 'aguardando envio',
      enviando: 'enviando',
      salva: 'respondida',
      salvaEmBranco: 'deixada em branco',
      erro: 'com erro no envio',
      naoContada: 'não contada',
      marcada: 'marcada para revisar',
    },
    simbolo: {
      vazia: '○',
      pendente: '…',
      enviando: '…',
      salva: '✓',
      salvaEmBranco: '✓',
      erro: '!',
      naoContada: '✗',
      marcada: '⚑',
    },
    nomeDoItemDoMapa: (numero: number, estado: string, marcada: boolean) =>
      `Questão ${numero}, ${estado}${marcada ? ', marcada para revisar' : ''}`,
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
