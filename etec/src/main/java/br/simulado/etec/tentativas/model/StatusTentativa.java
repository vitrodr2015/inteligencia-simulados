package br.simulado.etec.tentativas.model;

/** O estado da tentativa (contrato, seção 6). Só EM_ANDAMENTO muda; os outros dois são finais. */
public enum StatusTentativa {
	EM_ANDAMENTO,
	FINALIZADA,
	EXPIRADA
}
