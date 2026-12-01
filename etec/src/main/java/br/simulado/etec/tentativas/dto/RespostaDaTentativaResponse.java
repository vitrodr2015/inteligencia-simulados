package br.simulado.etec.tentativas.dto;

import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import io.swagger.v3.oas.annotations.media.Schema;

/** Uma resposta salva (seção 6): em respostas[] da tentativa e como saída do PUT (D96, D205). Sem acerto nem gabarito. */
@JsonPropertyOrder({ "questaoId", "alternativa", "tempoGastoMs" })
@JsonInclude(JsonInclude.Include.ALWAYS)
public record RespostaDaTentativaResponse(
		@Schema(description = "Mesmo valor de questoes[].questaoId da tentativa.")
		UUID questaoId,
		@Schema(description = "Letra salva (A a E); nula quando ficou em branco.", nullable = true)
		String alternativa,
		@Schema(description = "Total acumulado na questão, em milissegundos; nulo enquanto nunca foi enviado.", nullable = true)
		Long tempoGastoMs) {

}
