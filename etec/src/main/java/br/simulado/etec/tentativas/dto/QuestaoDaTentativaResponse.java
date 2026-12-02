package br.simulado.etec.tentativas.dto;

import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Uma questão na visão do aluno (D75, D192). DTO próprio, e não o do ADMIN com campos escondidos: um campo novo na visão do ADMIN
 * não chega ao aluno sem que alguém o escreva aqui. Sem gabarito, explicação, dificuldade, subtópico nem status da versão.
 */
@JsonPropertyOrder({ "ordem", "questaoId", "versao", "textoApoio", "grupoApoio", "enunciado", "imagemUrl", "alternativas" })
@JsonInclude(JsonInclude.Include.ALWAYS)
@Schema(description = "Questão da tentativa, sem gabarito nem explicação.")
public record QuestaoDaTentativaResponse(

		@Schema(description = "Número da questão na prova.")
		int ordem,

		@Schema(description = "Id público da questão.")
		UUID questaoId,

		@Schema(description = "Versão fixada no início da tentativa.")
		int versao,

		@Schema(nullable = true)
		String textoApoio,

		@Schema(nullable = true)
		Integer grupoApoio,

		String enunciado,

		@Schema(nullable = true)
		String imagemUrl,

		@Schema(description = "As cinco alternativas, de A a E.")
		List<AlternativaDaTentativaResponse> alternativas) {

}
