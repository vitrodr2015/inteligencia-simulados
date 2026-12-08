import { ESPERAS_DO_REENVIO_MS, TETO_DO_RETRY_AFTER_S } from './filaEmMemoria';
import {
  resultadoDoFinalizar,
  type MotivoDeEncerramento,
  type NotaDaTentativa,
  type ResultadoDoFinalizar,
} from './resultadoDoEnvio';

// O finalizar (D260). Chamado pelo 0:00 e pelo botão "Finalizar prova" (D264), pela MESMA máquina de encerramento. Devolve a lista
// branca do 200 (D263); nada além dela sai daqui.

/** Quantas esperas (1, 2, 4, 8 e 15 s) antes de desistir de reenviar sozinho e oferecer "Tentar de novo". */
export const MAXIMO_DE_REENVIOS_DO_FINALIZAR = ESPERAS_DO_REENVIO_MS.length;

export type MotivoDaFalhaDoFinalizar =
  'rede' | 'servidor' | 'limite' | 'ocupado' | 'rejeitada' | 'permissao' | 'sessao' | 'tentativa';

export type ResultadoFinal =
  /** O servidor encerrou a tentativa (200, ou 409 de "já encerrada", que não é erro). `motivo` é o que ele disse. */
  | {
      readonly tipo: 'terminou';
      readonly motivo: MotivoDeEncerramento | null;
      /** A lista branca do 200 (D263); null no 409 de "já encerrada", que não traz corpo. */
      readonly nota: NotaDaTentativa | null;
      /** `true` quando veio do 200 do finalizar: sem nota, a tela final é a NEUTRA (D267). */
      readonly doFinalizar: boolean;
    }
  | { readonly tipo: 'falhou'; readonly motivo: MotivoDaFalhaDoFinalizar }
  /** A conta da aba mudou ou a execução foi parada: nada saiu (ou nada mais sai). */
  | { readonly tipo: 'parado' };

export interface OpcoesDoFinalizador {
  contaId: string;
  /** A conta da aba agora. O finalizar só sai se for a MESMA do registro (como na fila, D257). */
  contaAtual: () => string | null;
  /** Faz o POST. Resolve com a resposta; rejeita com o erro (ErroDaApi para HTTP, outro para rede). */
  enviar: () => Promise<unknown>;
}

function falhaDe(resultado: ResultadoDoFinalizar): MotivoDaFalhaDoFinalizar | null {
  switch (resultado.tipo) {
    case 'semSessao':
      return 'sessao';
    case 'semPermissao':
      return 'permissao';
    case 'rejeitada':
    case 'naoEncerrada':
      return 'rejeitada';
    case 'tentativaDesconhecida':
      return 'tentativa';
    default:
      return null;
  }
}

/** Uma execução por vez (single-flight): chamar de novo enquanto roda devolve a mesma promessa. */
export function criarFinalizador(opcoes: OpcoesDoFinalizador) {
  let execucao: Promise<ResultadoFinal> | null = null;
  let parado = false;
  let liberarEspera: (() => void) | null = null;

  const esperar = (ms: number) =>
    new Promise<void>((resolver) => {
      const temporizador = setTimeout(resolver, ms);
      liberarEspera = () => {
        clearTimeout(temporizador);
        resolver();
      };
    });

  async function rodar(): Promise<ResultadoFinal> {
    for (let reenvios = 0; ; reenvios += 1) {
      if (parado || opcoes.contaAtual() !== opcoes.contaId) return { tipo: 'parado' };
      const resultado = await opcoes.enviar().then(resultadoDoFinalizar, resultadoDoFinalizar);
      if (parado) return { tipo: 'parado' };

      if (resultado.tipo === 'finalizada') {
        return {
          tipo: 'terminou',
          motivo: resultado.status,
          nota: resultado.nota,
          doFinalizar: true,
        };
      }
      if (resultado.tipo === 'jaEncerrada') {
        return { tipo: 'terminou', motivo: resultado.motivo, nota: null, doFinalizar: false };
      }
      const falha = falhaDe(resultado);
      if (falha !== null) return { tipo: 'falhou', motivo: falha };
      if (resultado.tipo !== 'tentarDepois') return { tipo: 'falhou', motivo: 'rede' };

      if (reenvios >= MAXIMO_DE_REENVIOS_DO_FINALIZAR) {
        return { tipo: 'falhou', motivo: resultado.motivo };
      }
      const deRetryAfter =
        (resultado.motivo === 'limite' || resultado.motivo === 'ocupado') &&
        resultado.segundos !== null;
      const espera = deRetryAfter
        ? Math.min(resultado.segundos ?? 0, TETO_DO_RETRY_AFTER_S) * 1000
        : (ESPERAS_DO_REENVIO_MS[reenvios] as number);
      await esperar(espera);
    }
  }

  return {
    executar(): Promise<ResultadoFinal> {
      parado = false;
      execucao ??= rodar().finally(() => {
        execucao = null;
      });
      return execucao;
    },
    /** A tela saiu, a sessão acabou ou a conta mudou: a espera termina e nada mais sai. */
    parar() {
      parado = true;
      liberarEspera?.();
    },
  };
}

export type Finalizador = ReturnType<typeof criarFinalizador>;
