package br.simulado.etec.tentativas.dto;

import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

/** Uma resposta já salva (seção 6). Ainda não há como salvar: a lista vem vazia até a rota de resposta existir. */
@JsonPropertyOrder({ "questaoId", "alternativa", "tempoGastoMs" })
@JsonInclude(JsonInclude.Include.ALWAYS)
public record RespostaDaTentativaResponse(UUID questaoId, String alternativa, Long tempoGastoMs) {

}
