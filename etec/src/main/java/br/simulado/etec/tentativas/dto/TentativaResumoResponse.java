package br.simulado.etec.tentativas.dto;

import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import br.simulado.etec.tentativas.model.StatusTentativa;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Uma tentativa no histórico do aluno (Q17, D217): um RESUMO, sem questões, gabarito nem explicação. Ordem fixa (D72) e nulo
 * sempre como {@code null} (D73).
 */
@JsonPropertyOrder({ "id", "provaId", "tituloDaProva", "status", "iniciadaEm", "prazoEm", "finalizadaEm", "acertos", "nota",
		"total" })
@JsonInclude(JsonInclude.Include.ALWAYS)
@Schema(description = "Resumo de uma tentativa do aluno. Não traz questões, gabarito nem explicação.")
public record TentativaResumoResponse(
		@Schema(description = "Identificador público da tentativa (UUID).")
		UUID id,
		@Schema(description = "Prova da tentativa.")
		UUID provaId,
		@Schema(description = "Título da prova.")
		String tituloDaProva,
		StatusTentativa status,
		@Schema(description = "Início, definido pelo servidor, em UTC com três casas de milissegundos.")
		Instant iniciadaEm,
		@Schema(description = "Fim do prazo, definido pelo servidor: início mais a duração da prova.")
		Instant prazoEm,
		@Schema(description = "Fim da tentativa; nulo enquanto está em andamento.", nullable = true)
		Instant finalizadaEm,
		@Schema(description = "Quantidade de acertos; nulo enquanto está em andamento (o acerto só aparece depois de encerrada).",
				nullable = true)
		Integer acertos,
		@Schema(description = "Nota (na ETEC, o número de acertos); nula enquanto está em andamento.", nullable = true)
		Integer nota,
		@Schema(description = "Número de questões da tentativa.")
		int total) {
}
