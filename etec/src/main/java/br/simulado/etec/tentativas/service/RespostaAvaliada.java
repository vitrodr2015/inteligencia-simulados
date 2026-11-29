package br.simulado.etec.tentativas.service;

/**
 * Uma resposta já conferida com o gabarito da versão do snapshot: a letra marcada (nula = em branco) e se acertou. É a entrada da
 * pontuação, montada com o que está na tabela de respostas.
 */
public record RespostaAvaliada(String alternativa, boolean acertou) {

	public RespostaAvaliada {
		if (alternativa == null && acertou) {
			throw new IllegalArgumentException("Uma resposta em branco não pode contar como acerto.");
		}
	}

}
