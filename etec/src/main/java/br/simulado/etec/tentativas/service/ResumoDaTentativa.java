package br.simulado.etec.tentativas.service;

import br.simulado.etec.tentativas.model.Tentativa;

/**
 * O que o finalizar entrega (D52, D206): a tentativa já encerrada e a contagem DERIVADA das respostas salvas (D208). A nota vem da
 * própria tentativa, que a gravou ao encerrar.
 */
public record ResumoDaTentativa(Tentativa tentativa, Pontuacao pontuacao) {

}
