package br.simulado.etec.tentativas.dto;

import java.util.Optional;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * Entrada de PUT /tentativas/{id}/respostas/{questaoId} (D200). É uma classe, e não um record, porque {@code alternativa} OMITIDA
 * (400) é diferente de {@code "alternativa": null} (em branco, D97): o campo só deixa de ser nulo quando o JSON traz a chave, que é
 * quando o Jackson chama o setter. O teto do tempo depende da prova e fica no serviço (Q10).
 */
@Schema(description = "Resposta de uma questão. Qualquer outro campo enviado é ignorado.")
public class RespostaRequest {

	/** Nulo = a chave não veio; vazio = veio null (em branco). */
	@NotNull(message = "A alternativa é obrigatória: de A a E, ou null para deixar em branco.")
	private Optional<@Pattern(regexp = "[A-E]", message = "A letra deve ser A, B, C, D ou E.") String> alternativa;

	@PositiveOrZero(message = "O tempo gasto não pode ser negativo.")
	private Long tempoGastoMs;

	/** A anotação fica no setter: o campo é privado e só ele aparece como propriedade para a documentação. */
	@Schema(description = "Obrigatória: uma letra de A a E, ou null para deixar em branco. Omitir a chave dá 400.", type = "string",
			nullable = true, pattern = "^[A-E]$", requiredMode = Schema.RequiredMode.REQUIRED)
	public void setAlternativa(String letra) {
		this.alternativa = Optional.ofNullable(letra);
	}

	public void setTempoGastoMs(Long tempoGastoMs) {
		this.tempoGastoMs = tempoGastoMs;
	}

	/** A letra, ou null para em branco. Só vale depois da validação, que garante a chave presente. */
	public String letra() {
		return alternativa == null ? null : alternativa.orElse(null);
	}

	@Schema(description = "Total acumulado na questão, de 0 até a duração da prova em milissegundos. Omitido ou null mantém o salvo.",
			nullable = true)
	public Long getTempoGastoMs() {
		return tempoGastoMs;
	}

}
