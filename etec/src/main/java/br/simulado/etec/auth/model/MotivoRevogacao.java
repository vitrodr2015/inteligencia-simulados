package br.simulado.etec.auth.model;

/**
 * Por que um refresh foi revogado (coluna {@code refresh_token.motivo_revogacao}). {@link #ROTACAO} e {@link #REAPROVEITAMENTO}
 * distinguem o REUSO: reapresentar um refresh já rotacionado é o sinal de roubo (D49, D134); os outros motivos dão só 401.
 * (A regra da janela de reaproveitamento, que decide quando o reuso de um ROTACAO ainda é aceito, entra nas etapas seguintes.)
 */
public enum MotivoRevogacao {

	/** Trocado por um par novo no /auth/refresh. */
	ROTACAO,

	/** Encerrado por POST /auth/logout. */
	LOGOUT,

	/** Revogado em massa porque um refresh JÁ ROTACIONADO foi reapresentado. */
	REUSO,

	/** Revogado em massa pela troca de senha. */
	TROCA_SENHA,

	/** Revogado em massa pela exclusão da conta (DELETE /me, ainda não implementado). */
	EXCLUSAO,

	/**
	 * O filho que um reaproveitamento na janela substituiu por um par novo (Q10). NÃO é elegível a novo reaproveitamento:
	 * apresentá-lo é REUSO (D134), mesmo dentro da janela. Nada grava este motivo ainda (a lógica vem depois da migration V17).
	 */
	REAPROVEITAMENTO

}
