package br.simulado.etec.tentativas.service;

import java.util.List;

import br.simulado.etec.shared.programa.Programa;

/**
 * A regra de nota de um programa (D147, D198). A prova não guarda a regra: ela é escolhida pelo programa da prova, sem coluna
 * nova.
 */
public interface ScoringStrategy {

	/** O programa cuja regra esta é. */
	Programa programa();

	/**
	 * @param respostas as respostas salvas, no máximo uma por questão; a questão sem resposta salva não precisa vir
	 * @param total o número de questões do snapshot
	 */
	Pontuacao pontuar(List<RespostaAvaliada> respostas, int total);

}
