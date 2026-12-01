package br.simulado.etec.tentativas.dto;

import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import br.simulado.etec.tentativas.model.StatusTentativa;
import io.swagger.v3.oas.annotations.media.Schema;

/** A saída do finalizar (D52, D206): sem as questões e sem a revisão, que só o resultado traz. */
@JsonPropertyOrder({ "id", "status", "finalizadaEm", "nota", "total", "acertos", "erros", "emBranco" })
@JsonInclude(JsonInclude.Include.ALWAYS)
@Schema(description = "A tentativa encerrada e a contagem das respostas salvas. Não traz gabarito.")
public record TentativaFinalizadaResponse(
		@Schema(description = "Identificador público (UUID).")
		UUID id,
		@Schema(description = "FINALIZADA, ou EXPIRADA quando o pedido chegou depois do prazo mais a tolerância.")
		StatusTentativa status,
		@Schema(description = "Fim da tentativa: o instante em que o servidor recebeu o pedido, ou o prazoEm se expirou.")
		Instant finalizadaEm,
		@Schema(description = "Quantidade de acertos (na ETEC, a nota é o número de acertos).")
		int nota,
		@Schema(description = "Número de questões da tentativa.")
		int total,
		int acertos,
		@Schema(description = "Questões respondidas e erradas; não inclui as em branco.")
		int erros,
		@Schema(description = "Questões sem resposta ou salvas em branco.")
		int emBranco) {
}
