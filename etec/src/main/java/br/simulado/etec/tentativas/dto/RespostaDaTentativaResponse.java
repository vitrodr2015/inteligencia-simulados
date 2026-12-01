package br.simulado.etec.tentativas.dto;

import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

/** Uma resposta salva (seção 6): em respostas[] da tentativa e como saída do PUT (D96, D205). Sem acerto nem gabarito. */
@JsonPropertyOrder({ "questaoId", "alternativa", "tempoGastoMs" })
@JsonInclude(JsonInclude.Include.ALWAYS)
public record RespostaDaTentativaResponse(UUID questaoId, String alternativa, Long tempoGastoMs) {

}
