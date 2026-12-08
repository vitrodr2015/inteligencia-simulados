import type {
  EstadoDaQuestao,
  EventoDaFila,
  FilaDeRespostas,
  InfoDaQuestao,
  MotivoDoErro,
} from './FilaDeRespostas';
import {
  resultadoDoEnvio,
  type MotivoDeEncerramento,
  type ResultadoDoEnvio,
} from './resultadoDoEnvio';

/** Espera crescente do reenvio por rede e 5xx (D254): 1, 2, 4, 8 s, com teto de 15 s. */
export const ESPERAS_DO_REENVIO_MS = [1000, 2000, 4000, 8000, 15_000] as const;
/** Um Retry-After absurdo não deixa a resposta parada para sempre: acima disso vale este teto (o "Tentar agora" sempre existe). */
export const TETO_DO_RETRY_AFTER_S = 120;

export interface OpcoesDaFila {
  contaId: string;
  tentativaId: string;
  /** Faz o PUT. Resolve com a resposta salva; rejeita com o erro (ErroDaApi para HTTP, qualquer outro para rede). */
  enviar: (questaoId: string, alternativa: string | null) => Promise<unknown>;
  /** A conta da aba agora. A fila só envia se for a MESMA do registro (D257). */
  contaAtual: () => string | null;
  aoEvento?: (evento: EventoDaFila) => void;
}

interface Registro {
  readonly questaoId: string;
  /** `true` quando o aluno escolheu nesta tela; `false` quando veio do servidor (restaurar). */
  local: boolean;
  escolha: string | null;
  /** O que o servidor já confirmou nesta sessão da tela (ou que veio do GET). */
  confirmada: string | null | undefined;
  /** Cada envio tem um número; a resposta de um envio que não é o último é ignorada. */
  sequenciaDeEnvio: number;
  emVoo: boolean;
  valorEmVoo: string | null | undefined;
  falhas: number;
  estado: EstadoDaQuestao;
  motivoDoErro: MotivoDoErro | null;
  reenviaEmSegundos: number | null;
  motivoDoEncerramento: MotivoDeEncerramento | null;
  temporizador: ReturnType<typeof setTimeout> | null;
}

const SEM_REGISTRO: InfoDaQuestao = {
  estado: 'vazia',
  escolha: undefined,
  motivoDoErro: null,
  reenviaEmSegundos: null,
  motivoDoEncerramento: null,
};

/** Fila de respostas EM MEMÓRIA (fatia 4b). A chave lógica de cada resposta é `contaId:tentativaId:questaoId` (D254). */
export function criarFilaEmMemoria(opcoes: OpcoesDaFila): FilaDeRespostas & {
  reabrir(): void;
  definirAoEvento(aoEvento: (evento: EventoDaFila) => void): void;
} {
  let aoEvento = opcoes.aoEvento;
  const registros = new Map<string, Registro>();
  const ouvintes = new Set<() => void>();
  let versao = 0;
  let descartada = false;
  let encerramento: { motivo: MotivoDeEncerramento | null } | null = null;
  let travada = false;

  const chave = (questaoId: string) => `${opcoes.contaId}:${opcoes.tentativaId}:${questaoId}`;

  function avisar() {
    versao += 1;
    for (const ouvinte of [...ouvintes]) ouvinte();
  }

  function limparTemporizador(registro: Registro) {
    if (registro.temporizador !== null) clearTimeout(registro.temporizador);
    registro.temporizador = null;
    registro.reenviaEmSegundos = null;
  }

  function obter(questaoId: string): Registro {
    let registro = registros.get(chave(questaoId));
    if (registro === undefined) {
      registro = {
        questaoId,
        local: false,
        escolha: null,
        confirmada: undefined,
        sequenciaDeEnvio: 0,
        emVoo: false,
        valorEmVoo: undefined,
        falhas: 0,
        estado: 'vazia',
        motivoDoErro: null,
        reenviaEmSegundos: null,
        motivoDoEncerramento: null,
        temporizador: null,
      };
      registros.set(chave(questaoId), registro);
    }
    return registro;
  }

  function descarregar() {
    descartada = true;
    for (const registro of registros.values()) limparTemporizador(registro);
    registros.clear();
    avisar();
  }

  function enviarAgora(registro: Registro) {
    if (descartada || encerramento !== null || registro.emVoo) return;
    if (opcoes.contaAtual() !== opcoes.contaId) {
      // A conta da aba mudou (outro aluno entrou, ou a sessão acabou): nada pendente desta conta sai com a sessão de outra (D257).
      descarregar();
      return;
    }
    limparTemporizador(registro);
    registro.emVoo = true;
    registro.estado = 'enviando';
    registro.motivoDoErro = null;
    const sequencia = (registro.sequenciaDeEnvio += 1);
    const alvo = registro.escolha;
    registro.valorEmVoo = alvo;
    avisar();

    void opcoes
      .enviar(registro.questaoId, alvo)
      .then(
        (resposta) => resultadoDoEnvio(resposta),
        (erro: unknown) => resultadoDoEnvio(erro),
      )
      .then((resultado) => concluir(registro, sequencia, alvo, resultado));
  }

  function falhar(registro: Registro, motivo: MotivoDoErro) {
    registro.estado = 'erro';
    registro.motivoDoErro = motivo;
    registro.reenviaEmSegundos = null;
    avisar();
  }

  function agendarReenvio(
    registro: Registro,
    resultado: Extract<ResultadoDoEnvio, { tipo: 'tentarDepois' }>,
  ) {
    registro.falhas += 1;
    const deRetryAfter =
      (resultado.motivo === 'limite' || resultado.motivo === 'ocupado') &&
      resultado.segundos !== null;
    const espera = deRetryAfter
      ? Math.min(resultado.segundos ?? 0, TETO_DO_RETRY_AFTER_S) * 1000
      : (ESPERAS_DO_REENVIO_MS[
          Math.min(registro.falhas, ESPERAS_DO_REENVIO_MS.length) - 1
        ] as number);
    registro.estado = 'erro';
    registro.motivoDoErro = resultado.motivo;
    registro.reenviaEmSegundos = Math.round(espera / 1000);
    registro.temporizador = setTimeout(() => {
      registro.temporizador = null;
      enviarAgora(registro);
    }, espera);
    avisar();
  }

  function concluir(
    registro: Registro,
    sequencia: number,
    alvo: string | null,
    resultado: ResultadoDoEnvio,
  ) {
    if (descartada) return;
    registro.emVoo = false;
    registro.valorEmVoo = undefined;
    if (sequencia !== registro.sequenciaDeEnvio) return; // resposta de um envio que já não é o último

    if (encerramento !== null) {
      // A tentativa terminou enquanto este envio estava a caminho: se o servidor o aceitou, vale; senão, não foi contado.
      if (resultado.tipo === 'salva' && registro.escolha === alvo) {
        registro.confirmada = alvo;
        registro.estado = 'salva';
      } else {
        registro.estado = 'naoContada';
        registro.motivoDoEncerramento = encerramento.motivo;
      }
      avisar();
      return;
    }

    switch (resultado.tipo) {
      case 'salva': {
        registro.confirmada = alvo;
        registro.falhas = 0;
        registro.motivoDoErro = null;
        if (registro.escolha !== alvo) {
          // O aluno mudou a escolha durante o envio: a MAIS NOVA vence. A resposta velha só confirma o que o servidor tem.
          registro.estado = 'pendente';
          avisar();
          enviarAgora(registro);
        } else {
          registro.estado = 'salva';
          avisar();
        }
        return;
      }
      case 'encerrada':
        encerrar(resultado.motivo);
        return;
      case 'questaoDesconhecida':
        falhar(registro, 'questao');
        aoEvento?.({ tipo: 'questaoDesconhecida' });
        return;
      case 'tentativaDesconhecida':
        descarregar();
        aoEvento?.({ tipo: 'tentativaDesconhecida' });
        return;
      case 'rejeitada':
        falhar(registro, 'rejeitada');
        return;
      case 'semPermissao':
        falhar(registro, 'permissao');
        return;
      case 'semSessao':
        falhar(registro, 'sessao');
        return;
      case 'tentarDepois':
        agendarReenvio(registro, resultado);
        return;
    }
  }

  function encerrar(motivo: MotivoDeEncerramento | null) {
    if (descartada || encerramento !== null) return;
    encerramento = { motivo };
    for (const registro of registros.values()) {
      limparTemporizador(registro);
      // O que está a caminho espera a própria resposta (pode ter chegado a tempo); o resto não chegou e não conta.
      if (!registro.emVoo && registro.estado !== 'salva' && registro.estado !== 'vazia') {
        registro.estado = 'naoContada';
        registro.motivoDoEncerramento = motivo;
      }
    }
    avisar();
    aoEvento?.({ tipo: 'encerrada', motivo });
  }

  return {
    registrar(questaoId, alternativa) {
      if (descartada || encerramento !== null || travada) return;
      const registro = obter(questaoId);
      registro.local = true;
      registro.escolha = alternativa;
      if (registro.emVoo && registro.valorEmVoo === alternativa) {
        avisar(); // duplo clique: o que já está a caminho é exatamente isto, não envia de novo
        return;
      }
      if (!registro.emVoo && registro.confirmada === alternativa) {
        limparTemporizador(registro);
        registro.estado = 'salva';
        registro.motivoDoErro = null;
        avisar();
        return;
      }
      if (registro.emVoo) {
        registro.estado = 'enviando'; // vai sair assim que a resposta em voo voltar: a última escolha vence
        avisar();
        return;
      }
      limparTemporizador(registro);
      registro.estado = 'pendente';
      enviarAgora(registro);
    },

    estadoDe(questaoId) {
      const registro = registros.get(chave(questaoId));
      if (registro === undefined) return SEM_REGISTRO;
      return {
        estado: registro.estado,
        escolha: registro.escolha,
        motivoDoErro: registro.motivoDoErro,
        reenviaEmSegundos: registro.reenviaEmSegundos,
        motivoDoEncerramento: registro.motivoDoEncerramento,
      };
    },

    pendentes() {
      return [...registros.values()]
        .filter((r) => r.estado === 'pendente' || r.estado === 'enviando' || r.estado === 'erro')
        .map((r) => r.questaoId);
    },

    descarregar,

    ouvir(aoMudar) {
      ouvintes.add(aoMudar);
      return () => ouvintes.delete(aoMudar);
    },

    restaurar(respostas) {
      if (descartada) return;
      let mudou = false;
      for (const { questaoId, alternativa } of respostas) {
        if (registros.has(chave(questaoId))) continue; // escolha local (pendente, em envio ou salva) nunca é sobrescrita
        const registro = obter(questaoId);
        registro.escolha = alternativa;
        registro.confirmada = alternativa;
        registro.estado = 'salva';
        mudou = true;
      }
      if (mudou) avisar();
    },

    adotarDoServidor(respostas) {
      if (descartada || encerramento !== null) return;
      let mudou = false;
      for (const { questaoId, alternativa } of respostas) {
        const existente = registros.get(chave(questaoId));
        if (
          existente !== undefined &&
          (existente.estado === 'pendente' ||
            existente.estado === 'enviando' ||
            existente.estado === 'erro')
        ) {
          continue;
        } // o que ainda não chegou ao servidor nunca é trocado
        if (alternativa === undefined) {
          if (existente !== undefined) {
            registros.delete(chave(questaoId));
            mudou = true;
          }
          continue;
        }
        const registro = existente ?? obter(questaoId);
        registro.escolha = alternativa;
        registro.confirmada = alternativa;
        registro.estado = 'salva';
        mudou = true;
      }
      if (mudou) avisar();
    },

    tentarAgora(questaoId) {
      if (descartada || encerramento !== null) return;
      const alvos = questaoId === undefined ? [...registros.values()] : [obter(questaoId)];
      for (const registro of alvos) {
        if (registro.estado === 'erro' || registro.estado === 'pendente') enviarAgora(registro);
      }
    },

    encerrar,
    encerramento: () => encerramento,

    travar() {
      if (descartada || encerramento !== null || travada) return;
      travada = true;
      for (const registro of registros.values()) {
        if (registro.estado === 'erro' || registro.estado === 'pendente') enviarAgora(registro);
      }
      avisar();
    },
    travada: () => travada,

    aguardarEnvios(limiteMs) {
      const nadaAguardando = () =>
        descartada ||
        ![...registros.values()].some(
          (r) => r.estado === 'pendente' || r.estado === 'enviando' || r.estado === 'erro',
        );
      return new Promise<void>((resolver) => {
        if (nadaAguardando()) {
          resolver();
          return;
        }
        const concluir = () => {
          clearTimeout(temporizador);
          ouvintes.delete(verificar);
          resolver();
        };
        const verificar = () => {
          if (nadaAguardando()) concluir();
        };
        const temporizador = setTimeout(concluir, limiteMs);
        ouvintes.add(verificar);
      });
    },

    temEscolhaLocal: () => [...registros.values()].some((registro) => registro.local),
    obterVersao: () => versao,

    /** Usada pelo hook sob o StrictMode (o efeito roda, desmonta e roda de novo): volta a aceitar uso, vazia. */
    reabrir() {
      descartada = false;
    },

    /** Troca quem recebe os eventos da fila (a tela, que muda a cada desenho). */
    definirAoEvento(novo) {
      aoEvento = novo;
    },
  };
}
