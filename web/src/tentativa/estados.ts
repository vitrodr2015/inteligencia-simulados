import { textos } from '../textos';
import type { InfoDaQuestao } from './FilaDeRespostas';

// Texto e símbolo de cada estado de uma questão. O estado SEMPRE tem texto (e símbolo): nunca só cor (D255).

/** O texto visível do estado da questão. Nunca diz se a resposta está certa ou errada. */
export function textoDoEstado(info: InfoDaQuestao): string {
  const t = textos.tentativa.estado;
  switch (info.estado) {
    case 'vazia':
      return t.vazia;
    case 'pendente':
      return t.pendente;
    case 'enviando':
      return t.enviando;
    case 'salva':
      return info.escolha === null ? t.salvaEmBranco : t.salva;
    case 'naoContada':
      return info.motivoDoEncerramento === 'EXPIRADA' ? t.naoContadaDoTempo : t.naoContadaEncerrada;
    case 'erro':
      switch (info.motivoDoErro) {
        case 'limite':
          return t.limite(info.reenviaEmSegundos);
        case 'ocupado':
          return t.ocupado(info.reenviaEmSegundos);
        case 'rejeitada':
          return t.rejeitada;
        case 'permissao':
          return t.permissao;
        case 'sessao':
          return t.sessao;
        case 'questao':
          return t.questao;
        default:
          return t.reenviando(info.reenviaEmSegundos);
      }
  }
}

type ChaveDoMapa = keyof typeof textos.tentativa.nomeNoMapa & keyof typeof textos.tentativa.simbolo;

function chaveDoMapa(info: InfoDaQuestao): ChaveDoMapa {
  if (info.estado === 'salva') return info.escolha === null ? 'salvaEmBranco' : 'salva';
  return info.estado;
}

export function nomeNoMapa(info: InfoDaQuestao): string {
  return textos.tentativa.nomeNoMapa[chaveDoMapa(info)];
}

export function simboloNoMapa(info: InfoDaQuestao): string {
  return textos.tentativa.simbolo[chaveDoMapa(info)];
}

/** Conta como "respondida" a questão em que o aluno escolheu uma letra (em branco e não contada ficam de fora). */
export function estaRespondida(info: InfoDaQuestao): boolean {
  return typeof info.escolha === 'string' && info.estado !== 'naoContada';
}
