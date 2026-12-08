import type { Middleware } from 'openapi-fetch';
import type { criarCliente } from '../api/cliente';
import { codigoDoCorpo, erroDaResposta, esperaDoCabecalho } from '../api/erro';
import type { components } from '../api/schema';
import {
  criarArmazenamentoDaFilaEmMemoria,
  type ArmazenamentoDaFila,
} from '../fila/armazenamentoDaFila';
import { gravarTodosOsLotes } from '../fila/lotesEmAberto';
import { TEMPOS_PADRAO, type TemposDaFila } from '../fila/persistenciaDaFila';
import type { Armazenamento } from './armazenamento';
import type { Bloqueio, Gerenciador } from './bloqueio';
import { criarRelogioDoServidor, type RelogioDoServidor } from '../relogio/relogioDoServidor';
import type { Canal, EventoDoCanal } from './canal';

export type Usuario = components['schemas']['UsuarioResponse'];
export type DadosDeCadastro = components['schemas']['RegistroRequest'];
type Api = ReturnType<typeof criarCliente>;
type Tokens = components['schemas']['TokensResponse'];

/**
 * REGRA DOS ~20 s (D233 e D241). O servidor aceita reapresentar UMA vez um refresh já rotacionado durante 30 s (D227, janela
 * contada a partir da rotação). O cliente usa só 20 s, contados do PRIMEIRO envio: os 10 s que sobram cobrem a latência de
 * ida (o pedido repetido tem de CHEGAR antes de a janela fechar) e a diferença entre o relógio local e o do servidor. Passado
 * esse tempo, reapresentar o refresh seria REUSO e derrubaria todas as sessões do aluno (D134): vai-se ao login sem reapresentar.
 */
export const LIMITE_DO_MARCADOR_MS = 20_000;

/** Tempo máximo de espera de refresh e logout. Tem de ser menor que a margem de 10 s da regra acima. */
export const TEMPO_LIMITE_DA_CHAMADA_MS = 10_000;

const BLOQUEIO_DO_REFRESH = 'simulados-etec-refresh';
const ROTAS_DE_AUTENTICACAO = '/api/v1/auth/';
/** Cabeçalho INTERNO (nunca sai pela rede): pede ao middleware que não renove nem repita esta chamada. */
const MARCA_SEM_RENOVACAO = 'X-Simulados-Sem-Renovacao';

export type ResultadoDaRenovacao = 'renovado' | 'perdida';
/** `outra-conta`: outro aluno entrou neste navegador; esta aba perdeu a sessão SEM tocar no registro dele (D245). */
export type MotivoDoEncerramento = 'sair' | 'perdida' | 'outra-conta';

/** Lançado por carregarUsuario quando o registro da sessão é de OUTRA conta: a aba já perdeu a sessão e avisou a interface. */
export class SessaoDeOutraConta extends Error {
  constructor() {
    super('Outra conta entrou neste navegador');
    this.name = 'SessaoDeOutraConta';
  }
}

/**
 * O refresh não deu resposta conclusiva (rede caída, tempo esgotado, 5xx, 429 ou 503). A sessão NÃO foi perdida: dentro dos
 * ~20 s do primeiro envio uma nova tentativa reapresenta o mesmo refresh; depois disso a próxima renovação manda ao login.
 */
export class ErroDeRenovacao extends Error {
  readonly status: number | null;
  readonly esperarSegundos: number | null;

  constructor(status: number | null, esperarSegundos: number | null = null) {
    super(
      status === null
        ? 'Falha de rede ao renovar a sessão'
        : `Falha ao renovar a sessão (${status})`,
    );
    this.name = 'ErroDeRenovacao';
    this.status = status;
    this.esperarSegundos = esperarSegundos;
  }
}

export interface Dependencias {
  api: Api;
  armazenamento: Armazenamento;
  bloqueio: Bloqueio;
  canal: Canal;
  /** Relógio local em ms; injetável para testar a regra dos ~20 s. */
  agora?: () => number;
  /** O relógio do servidor da aba (D258): recebe uma amostra de CADA resposta da API, neste middleware e só aqui. */
  relogio?: RelogioDoServidor;
  /** O armazenamento da fila de respostas e das marcas (fatia 5a): o mesmo banco da sessão. Sem ele, só memória. */
  armazenamentoDaFila?: ArmazenamentoDaFila;
  /** Os tempos da gravação em lote da fila (os testes de tela usam lote sem temporizador). */
  temposDaFila?: TemposDaFila;
  /** Os Web Locks da UMA aba por prova (fatia 5b, D270). Sem ele não há proteção de aba única (jsdom, navegador antigo). */
  gerenciadorDeProva?: Gerenciador;
}

function ehRotaDeAutenticacao(pedido: Request): boolean {
  return new URL(pedido.url).pathname.startsWith(ROTAS_DE_AUTENTICACAO);
}

async function codigoDaResposta(resposta: Response): Promise<string | null> {
  try {
    return codigoDoCorpo(await resposta.clone().json());
  } catch {
    return null;
  }
}

export function criarGerente({
  api,
  armazenamento,
  bloqueio,
  canal,
  agora = Date.now,
  relogio = criarRelogioDoServidor(),
  armazenamentoDaFila = criarArmazenamentoDaFilaEmMemoria(),
  temposDaFila = TEMPOS_PADRAO,
  gerenciadorDeProva,
}: Dependencias) {
  /**
   * O access token vive SÓ aqui, na memória (D239). Nunca vai para estado do React, cache do React Query, chave de query, URL,
   * armazenamento, log nem mensagem de erro. Recarregar a página o zera: a restauração pega outro com o refresh.
   */
  let access: string | null = null;
  /**
   * O id PÚBLICO da conta com que esta aba está logada (o `id` de GET /me; D245). Não é segredo e não é token. null = ainda não
   * identificada. Serve para a aba nunca virar outra conta em silêncio quando outro aluno entra neste navegador.
   */
  let contaDaAba: string | null = null;
  /**
   * Esta aba já encerrou a sessão (logout, perda ou troca de conta) e ainda não entrou nem restaurou de novo. Enquanto for
   * verdade, NENHUMA renovação acontece: sem conta conhecida, uma renovação tardia (um 401 que chegou depois) leria o registro
   * de OUTRO aluno que entrou neste navegador e viraria essa conta em silêncio (D245). Só entrar() e restaurar() a desligam.
   */
  let encerrada = false;
  let renovacaoEmVoo: Promise<ResultadoDaRenovacao> | null = null;
  /** A limpeza da abertura do app já rodou nesta carga de página. */
  let aberturaLimpa = false;
  const ouvintes = new Set<(motivo: MotivoDoEncerramento) => void>();

  function avisarOuvintes(motivo: MotivoDoEncerramento) {
    for (const ouvinte of ouvintes) ouvinte(motivo);
  }

  /**
   * Encerra a sessão LOCAL: zera o access primeiro (síncrono, não depende de nada), apaga o objeto da sessão SE ele for desta
   * conta e avisa. Se o registro é de OUTRA conta (D245), ele é do outro aluno: não se apaga e não se avisa as outras abas
   * (o aviso derrubaria a sessão dele).
   */
  async function encerrarLocal(motivo: MotivoDoEncerramento) {
    access = null;
    encerrada = true;
    const conta = contaDaAba;
    contaDaAba = null;
    let livre = true;
    try {
      livre = await armazenamento.apagarSessaoDaConta(conta);
    } finally {
      if (livre) canal.emitir({ tipo: motivo === 'sair' ? 'encerrada' : 'perdida' });
      avisarOuvintes(motivo);
    }
  }

  /**
   * Troca de conta (D245): o registro da sessão é de OUTRO aluno. Esta aba larga a sessão SEM enviar esse refresh à API, SEM
   * apagar o registro (é dele) e SEM avisar as outras abas; zera o access e leva ao login com um aviso próprio.
   */
  function perderPorOutraConta() {
    access = null;
    encerrada = true;
    contaDaAba = null;
    avisarOuvintes('outra-conta');
  }

  canal.ouvir((evento: EventoDoCanal) => {
    if (evento.tipo === 'entrou') {
      // Outra aba entrou com uma conta: só quem está logado com OUTRA conta larga a sessão; a mesma conta ignora o evento.
      if (contaDaAba !== null && evento.contaId !== contaDaAba) perderPorOutraConta();
      return;
    }
    // Outra aba encerrou a sessão: o objeto já foi apagado por ela; aqui só se zera a memória e se avisa a interface.
    access = null;
    encerrada = true;
    contaDaAba = null;
    avisarOuvintes(evento.tipo === 'perdida' ? 'perdida' : 'sair');
  });

  async function renovarSobBloqueio(): Promise<ResultadoDaRenovacao> {
    // Sessão já encerrada nesta aba: não se toca na API nem no registro (que pode ser de outro aluno agora).
    if (encerrada) return 'perdida';
    // SEMPRE relê o refresh atual do IndexedDB aqui dentro: outra aba pode ter rotacionado enquanto esta esperava o bloqueio,
    // e o que esta aba tinha na memória já pode estar invalidado (D240).
    const sessao = await armazenamento.lerSessao();
    if (sessao === null) {
      access = null;
      return 'perdida';
    }
    // Troca de conta (D245): o refresh relido é de outro aluno. NÃO o envia, NÃO o apaga: esta aba larga a sessão.
    if (contaDaAba !== null && sessao.contaId !== undefined && sessao.contaId !== contaDaAba) {
      perderPorOutraConta();
      return 'perdida';
    }

    const agoraMs = agora();
    if (
      sessao.atualizandoDesde !== null &&
      agoraMs - sessao.atualizandoDesde > LIMITE_DO_MARCADOR_MS
    ) {
      // Um envio sem resposta conhecida, de mais de ~20 s atrás: NÃO reapresenta (seria reuso, D134). Login.
      await encerrarLocal('perdida');
      return 'perdida';
    }

    // Marca o primeiro envio ANTES de enviar; uma repetição dentro dos 20 s mantém o marcador original.
    await armazenamento.gravarSessao({
      ...sessao,
      atualizandoDesde: sessao.atualizandoDesde ?? agoraMs,
    });

    let resultado;
    try {
      resultado = await api.POST('/api/v1/auth/refresh', {
        body: { refreshToken: sessao.refreshToken },
        signal: AbortSignal.timeout(TEMPO_LIMITE_DA_CHAMADA_MS),
      });
    } catch {
      // Rede caída ou tempo esgotado: resultado DESCONHECIDO. O marcador fica gravado.
      throw new ErroDeRenovacao(null);
    }

    const { data, response } = resultado;
    if (data !== undefined) {
      access = data.accessToken;
      await armazenamento.gravarSessao({
        ...sessao,
        refreshToken: data.refreshToken,
        atualizandoDesde: null,
      });
      return 'renovado';
    }
    if (response.status === 401 || response.status === 400) {
      // TOKEN_INVALIDO (ou pedido que o servidor não aceita): a sessão acabou. Login, sem reapresentar o refresh (D233).
      await encerrarLocal('perdida');
      return 'perdida';
    }
    if (response.status === 429 || response.status === 503) {
      // O servidor recusou ANTES de processar (limite de abuso ou transação desfeita, D129 e D176): o refresh continua como
      // estava, então o marcador volta ao valor anterior em vez de começar a contar os 20 s.
      await armazenamento.gravarSessao(sessao);
      throw new ErroDeRenovacao(response.status, esperaDoCabecalho(response));
    }
    // Qualquer outro erro (5xx): o servidor pode ter processado. Resultado desconhecido, marcador mantido.
    throw new ErroDeRenovacao(response.status);
  }

  /**
   * Renova o access token. Várias chamadas ao mesmo tempo NA MESMA ABA dividem UMA só requisição (single-flight); entre abas
   * quem manda é o bloqueio (D240).
   */
  function renovar(): Promise<ResultadoDaRenovacao> {
    renovacaoEmVoo ??= bloqueio(BLOQUEIO_DO_REFRESH, renovarSobBloqueio).finally(() => {
      renovacaoEmVoo = null;
    });
    return renovacaoEmVoo;
  }

  /**
   * Instala o par do signin. Sob o MESMO bloqueio do refresh (para um refresh de outra aba não sobrescrever, nem ser
   * sobrescrito por, o par novo), lê o GET /me ANTES de gravar: o registro nasce já com o id da conta, e nunca existe um refresh
   * novo sem dono para outra aba usar sem conferir (D245). Se o perfil não vem, a sessão não é aberta e o refresh é revogado.
   */
  async function instalarPar(tokens: Tokens): Promise<Usuario> {
    const usuario = await bloqueio(BLOQUEIO_DO_REFRESH, async () => {
      access = tokens.accessToken;
      encerrada = false; // um login explícito reabre a aba
      contaDaAba = null;
      const abandonar = async () => {
        access = null;
        try {
          await api.POST('/api/v1/auth/logout', {
            body: { refreshToken: tokens.refreshToken },
            signal: AbortSignal.timeout(TEMPO_LIMITE_DA_CHAMADA_MS),
          });
        } catch {
          // Sem rede: o refresh no servidor expira sozinho (24 h).
        }
      };
      let perfil;
      try {
        perfil = await api.GET('/api/v1/me', {
          headers: { [MARCA_SEM_RENOVACAO]: '1' },
          signal: AbortSignal.timeout(TEMPO_LIMITE_DA_CHAMADA_MS),
        });
      } catch (erro) {
        await abandonar();
        throw erro;
      }
      if (perfil.data === undefined) {
        await abandonar();
        throw erroDaResposta(perfil.error, perfil.response);
      }
      contaDaAba = perfil.data.id;
      // OUTRA conta entra (D274): a fila e as marcas de TODAS as outras contas são apagadas ANTES de qualquer leitura da fila pela
      // nova conta (as telas só leem depois do login). Falha do disco não bloqueia o login: o carregamento trata o resto como lixo.
      try {
        await armazenamentoDaFila.apagarDeOutrasContas(perfil.data.id);
      } catch {
        // sem disco: nada a apagar (a fila ficaria só em memória de qualquer jeito)
      }
      await armazenamento.gravarSessao({
        refreshToken: tokens.refreshToken,
        atualizandoDesde: null,
        contaId: perfil.data.id,
      });
      return perfil.data;
    });
    canal.emitir({ tipo: 'entrou', contaId: usuario.id });
    return usuario;
  }

  /**
   * Esta aba acabou de saber quem é a conta (GET /me). Sob o bloqueio: se o registro já é de OUTRA conta, a aba larga a sessão;
   * se o registro é antigo (sem id), grava o id; e avisa as outras abas com o evento "entrou" (só o id da conta).
   */
  async function identificar(contaId: string): Promise<void> {
    if (encerrada || contaDaAba === contaId) return; // resposta tardia de uma sessão que já acabou: nada a identificar
    const aceita = await bloqueio(BLOQUEIO_DO_REFRESH, async () => {
      if (contaDaAba === contaId) return null; // outra chamada igual já identificou
      const registro = await armazenamento.lerSessao();
      if (registro?.contaId !== undefined && registro.contaId !== contaId) {
        perderPorOutraConta();
        return false;
      }
      contaDaAba = contaId;
      if (registro !== null && registro.contaId === undefined) {
        await armazenamento.gravarSessao({ ...registro, contaId });
      }
      return true;
    });
    if (aceita === false) throw new SessaoDeOutraConta();
    if (aceita === true) canal.emitir({ tipo: 'entrou', contaId });
  }

  /**
   * Renovação REATIVA (D242). Anexa o access em toda chamada autenticada e, se ela volta 401 NAO_AUTENTICADO, faz UM refresh e
   * repete a chamada UMA vez. É seguro repetir mesmo o que não é idempotente (um POST): 401 quer dizer que o servidor não
   * processou o pedido. A repetição vai direto pelo fetch, fora do cliente, então não passa de novo por este middleware: não
   * existe laço. As rotas /auth/* (signin, cadastro, refresh, logout) não carregam token e nunca são repetidas.
   */
  const copiasParaRepetir = new WeakMap<Request, Request>();
  const middleware: Middleware = {
    onRequest({ request }) {
      relogio.aoEnviar(request); // o instante do ENVIO de TODO pedido (D258), antes de qualquer outra coisa
      if (ehRotaDeAutenticacao(request)) return undefined;
      const semRenovacao = request.headers.has(MARCA_SEM_RENOVACAO);
      request.headers.delete(MARCA_SEM_RENOVACAO); // a marca é interna: nunca sai pela rede
      if (access !== null) request.headers.set('Authorization', `Bearer ${access}`);
      // Sem cópia guardada, o onResponse não renova nem repete (usado pelo GET /me do signin, que roda sob o bloqueio).
      if (!semRenovacao) copiasParaRepetir.set(request, request.clone());
      return request;
    },
    async onResponse({ request, response }) {
      relogio.aoReceber(request, response); // e a amostra de TODA resposta, com o `Date` do servidor
      const copia = copiasParaRepetir.get(request);
      if (copia === undefined) return undefined; // rota de autenticação: sem repetição
      copiasParaRepetir.delete(request);
      if (response.status !== 401 || (await codigoDaResposta(response)) !== 'NAO_AUTENTICADO')
        return undefined;

      const enviado = request.headers.get('Authorization');
      // Se outra chamada já renovou enquanto esta voava, o access da memória é mais novo que o enviado: basta repetir.
      const jaRenovado = access !== null && enviado !== `Bearer ${access}`;
      if (!jaRenovado && (await renovar()) === 'perdida') return undefined; // a sessão já foi encerrada; o 401 segue
      if (access === null) return undefined;

      copia.headers.set('Authorization', `Bearer ${access}`);
      const repetida = await globalThis.fetch(copia);
      // 401 de novo com o access recém-renovado: a sessão não se sustenta. Encerra, sem tentar mais nada.
      if (repetida.status === 401) await encerrarLocal('perdida');
      return repetida;
    },
  };

  return {
    /** O cliente tipado deste gerente (com o middleware ligado): as telas chamam a API por ele. */
    api,
    /** O relógio do servidor desta aba: a tela do contador o consulta (D258). */
    relogio,
    middleware,
    renovar,

    /**
     * POST /auth/signin e GET /me (D245). Erro HTTP vira ErroDaApi; falha de rede propaga. A senha não fica guardada em lugar
     * nenhum. Devolve o usuário: a sessão só abre se o perfil veio.
     */
    async entrar(email: string, senha: string): Promise<Usuario> {
      const { data, error, response } = await api.POST('/api/v1/auth/signin', {
        body: { email, senha },
      });
      if (data === undefined) throw erroDaResposta(error, response);
      return instalarPar(data);
    },

    /** POST /auth/register (201 com o usuário, sem tokens: o aluno entra depois pelo signin, D23). */
    async cadastrar(dados: DadosDeCadastro): Promise<Usuario> {
      const { data, error, response } = await api.POST('/api/v1/auth/register', { body: dados });
      if (data === undefined) throw erroDaResposta(error, response);
      return data;
    },

    /** GET /me. Também identifica a conta desta aba (D245); lança SessaoDeOutraConta se o registro é de outro aluno. */
    async carregarUsuario(): Promise<Usuario> {
      const { data, error, response } = await api.GET('/api/v1/me');
      if (data === undefined) throw erroDaResposta(error, response);
      await identificar(data.id);
      return data;
    },

    /**
     * Restauração ao abrir o app: há sessão gravada? Então renova pelo bloqueio (a regra dos ~20 s vale aqui dentro).
     * Pode lançar ErroDeRenovacao (resultado desconhecido): a interface mostra "tentar de novo" sem ir ao login.
     */
    async restaurar(): Promise<'sem-sessao' | 'restaurada' | 'perdida'> {
      encerrada = false; // abrir o app (ou "tentar de novo") é uma restauração explícita
      if ((await armazenamento.lerSessao()) === null) return 'sem-sessao';
      return (await renovar()) === 'renovado' ? 'restaurada' : 'perdida';
    },

    /**
     * Logout (D243): chama POST /auth/logout com o refresh (o servidor revoga só ele, D135) e apaga a sessão local
     * INDEPENDENTE do resultado da chamada: rede caída não pode manter o aluno logado.
     */
    async sair(): Promise<void> {
      access = null;
      try {
        await bloqueio(BLOQUEIO_DO_REFRESH, async () => {
          const sessao = await armazenamento.lerSessao();
          if (sessao === null) return;
          // O registro é de OUTRO aluno (D245): não se revoga o refresh dele, e o encerrarLocal não o apaga.
          if (contaDaAba !== null && sessao.contaId !== undefined && sessao.contaId !== contaDaAba)
            return;
          try {
            await api.POST('/api/v1/auth/logout', {
              body: { refreshToken: sessao.refreshToken },
              signal: AbortSignal.timeout(TEMPO_LIMITE_DA_CHAMADA_MS),
            });
          } catch {
            // Sem rede: o refresh no servidor expira sozinho (24 h). Seguimos para apagar a sessão local.
          }
        });
      } finally {
        await encerrarLocal('sair');
      }
    },

    /** Perda de sessão por decisão da interface (por exemplo, GET /me recusado de vez). */
    perderSessao: () => encerrarLocal('perdida'),

    /** Chamado quando a sessão termina aqui OU em outra aba (BroadcastChannel). Devolve a função que cancela. */
    aoEncerrar(ouvinte: (motivo: MotivoDoEncerramento) => void): () => void {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },

    /** O armazenamento da fila de respostas (D268), o relógio local para a validade dos registros e os tempos do lote. */
    armazenamentoDaFila,
    temposDaFila,
    agora,
    gerenciadorDeProva,

    /**
     * Quantas respostas AINDA NÃO ENVIADAS (`pendente`, não as `naoContada`) a conta desta aba tem no disco, em todas as tentativas
     * (D274). Antes de contar, manda gravar já o lote de toda fila aberta (melhor esforço). `null` se a leitura do disco falhar:
     * o logout NÃO é bloqueado por isso.
     */
    async contarPendentesDaConta(): Promise<number | null> {
      const conta = contaDaAba;
      if (conta === null) return 0;
      try {
        await gravarTodosOsLotes();
        return await armazenamentoDaFila.contarPendentesDaConta(conta);
      } catch {
        return null;
      }
    },

    /** "Sair e perder" e o logout sem pendentes (D274): apaga a fila e as marcas da conta inteira. Falha do disco não impede o logout. */
    async apagarFilaDaConta(): Promise<void> {
      const conta = contaDaAba;
      if (conta === null) return;
      try {
        await armazenamentoDaFila.apagarDaConta(conta);
      } catch {
        // apagou o que deu: o resto vence por validade
      }
    },

    /**
     * A limpeza da ABERTURA do app (D275), UMA vez por carga de página: apaga o vencido e o estragado; com sessão ativa apaga também o
     * que é de conta diferente da desta aba; sem sessão (login) só o vencido. Falha do disco: segue em silêncio (memória e aviso
     * são da tela da prova).
     */
    async limparNaAbertura(): Promise<void> {
      if (aberturaLimpa) return;
      aberturaLimpa = true;
      try {
        await armazenamentoDaFila.limparNaAbertura(agora(), contaDaAba);
      } catch {
        // sem disco: nada a limpar
      }
    },

    /** O id público da conta com que esta aba está logada (ou null). Não é segredo; a fila de respostas confere antes de enviar (D257). */
    contaAtual: (): string | null => contaDaAba,

    /** Só para testes e guardas: há access em memória? (Nunca devolve o token.) */
    temAccess: () => access !== null,

    fechar(): void {
      canal.fechar();
    },
  };
}

export type Gerente = ReturnType<typeof criarGerente>;
