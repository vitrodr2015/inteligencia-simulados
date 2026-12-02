package br.simulado.etec.tentativas.service;

import br.simulado.etec.tentativas.model.Tentativa;

/**
 * Uma tentativa no histórico (Q17, D217): ela mesma (com a prova carregada, para o título), o total de questões do snapshot e os
 * acertos gravados. Os acertos só saem para fora de uma tentativa ENCERRADA: o mapper os esconde enquanto está em andamento.
 */
public record ResumoNoHistorico(Tentativa tentativa, long total, long acertos) {

}
