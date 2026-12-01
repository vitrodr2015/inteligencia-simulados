package br.simulado.etec.tentativas.service;

import java.util.List;
import java.util.UUID;

/**
 * O resultado de uma tentativa ENCERRADA (D89, D209): a nota gravada, a contagem derivada das respostas salvas e a revisão por
 * questão. Gabarito e explicação são os da versão do SNAPSHOT; o acerto é o gravado ao salvar (Q15). Só este tipo carrega o
 * gabarito para fora do serviço de tentativas.
 */
public record ResultadoDaTentativa(int nota, Pontuacao pontuacao, List<Item> itens) {

	/** Uma questão revisada. A em branco, ou nunca respondida, tem alternativaMarcada nula e correta falsa (D89). */
	public record Item(int ordem, UUID questaoId, String alternativaMarcada, String gabarito, boolean correta,
			String explicacao) {
	}

}
