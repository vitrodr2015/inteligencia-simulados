package br.simulado.etec.tentativas.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import br.simulado.etec.tentativas.model.StatusTentativa;
import io.swagger.v3.oas.annotations.media.Schema;

/** A tentativa como o aluno a vê (contrato, seção 6): ordem fixa (D72) e nulo sempre como {@code null} (D73). */
@JsonPropertyOrder({ "id", "provaId", "status", "iniciadaEm", "prazoEm", "tempoRestanteSegundos", "finalizadaEm", "nota",
		"questoes", "respostas" })
@JsonInclude(JsonInclude.Include.ALWAYS)
@Schema(description = "Tentativa do aluno. Nunca traz gabarito nem explicação.")
public record TentativaResponse(

		@Schema(description = "Identificador público (UUID).")
		UUID id,

		@Schema(description = "Prova da tentativa.")
		UUID provaId,

		StatusTentativa status,

		@Schema(description = "Início, definido pelo servidor, em UTC com três casas de milissegundos.")
		Instant iniciadaEm,

		@Schema(description = "Fim do prazo, definido pelo servidor: início mais a duração da prova.")
		Instant prazoEm,

		@Schema(description = "Segundos até o prazoEm, arredondados para baixo e nunca negativos; nulo fora de EM_ANDAMENTO.", nullable = true)
		Long tempoRestanteSegundos,

		@Schema(description = "Fim da tentativa; nulo enquanto está em andamento.", nullable = true)
		Instant finalizadaEm,

		@Schema(description = "Quantidade de acertos; nulo enquanto está em andamento.", nullable = true)
		Integer nota,

		@Schema(description = "As questões fixadas no início, na ordem da prova.")
		List<QuestaoDaTentativaResponse> questoes,

		@Schema(description = "As respostas já salvas.")
		List<RespostaDaTentativaResponse> respostas) {

}
