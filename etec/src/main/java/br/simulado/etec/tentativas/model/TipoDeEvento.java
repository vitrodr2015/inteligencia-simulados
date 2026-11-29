package br.simulado.etec.tentativas.model;

/** Os eventos de uma tentativa (D199). Não existe "abandonado". FINALIZADA é gravado a partir da fatia que encerra pelo aluno. */
public enum TipoDeEvento {
	INICIADA,
	FINALIZADA,
	EXPIRADA
}
