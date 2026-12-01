package br.simulado.etec.tentativas.dto;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import io.swagger.v3.oas.annotations.media.Schema;

/** O resultado da tentativa encerrada (D89, D209): a única saída do aluno que traz gabarito, e só depois de encerrar. */
@JsonPropertyOrder({ "nota", "total", "acertos", "erros", "emBranco", "itens" })
@JsonInclude(JsonInclude.Include.ALWAYS)
@Schema(description = "Resultado de uma tentativa FINALIZADA ou EXPIRADA, com a revisão questão a questão. Não traz o enunciado: combine com o GET da tentativa.")
public record ResultadoResponse(
		@Schema(description = "Quantidade de acertos (na ETEC, a nota é o número de acertos).")
		int nota,
		@Schema(description = "Número de questões da tentativa.")
		int total,
		int acertos,
		@Schema(description = "Questões respondidas e erradas; não inclui as em branco.")
		int erros,
		@Schema(description = "Questões sem resposta ou salvas em branco. acertos + erros + emBranco = total.")
		int emBranco,
		@Schema(description = "Uma entrada por questão, na ordem da prova.")
		List<ItemDoResultadoResponse> itens) {
}
