package br.simulado.etec.tentativas.dto;

import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import io.swagger.v3.oas.annotations.media.Schema;

/** Uma questão no resultado (D89, D209). Nulo sai como {@code null} (D73). */
@JsonPropertyOrder({ "ordem", "questaoId", "alternativaMarcada", "gabarito", "correta", "explicacao" })
@JsonInclude(JsonInclude.Include.ALWAYS)
public record ItemDoResultadoResponse(
		@Schema(description = "Posição da questão na prova, de 1 a N.")
		int ordem,
		@Schema(description = "Mesmo valor de questoes[].questaoId da tentativa.")
		UUID questaoId,
		@Schema(description = "Letra marcada (A a E); nula quando ficou em branco.", nullable = true)
		String alternativaMarcada,
		@Schema(description = "Letra certa, pela versão da questão fixada no início da tentativa.")
		String gabarito,
		@Schema(description = "Se a alternativa marcada é a certa; falso para a em branco.")
		boolean correta,
		@Schema(description = "Explicação da versão fixada no início; nula quando não há.", nullable = true)
		String explicacao) {
}
