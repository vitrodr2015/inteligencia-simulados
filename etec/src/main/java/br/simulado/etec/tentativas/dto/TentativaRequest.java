package br.simulado.etec.tentativas.dto;

import java.util.UUID;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/** Entrada de POST /tentativas. Só o provaId; datas, status e nota enviados no corpo são ignorados: são do servidor. */
@Schema(description = "Início de uma tentativa. Qualquer outro campo enviado é ignorado.")
public record TentativaRequest(

		@Schema(description = "Id público de uma prova publicada.")
		@NotNull(message = "A prova é obrigatória.")
		UUID provaId) {

}
