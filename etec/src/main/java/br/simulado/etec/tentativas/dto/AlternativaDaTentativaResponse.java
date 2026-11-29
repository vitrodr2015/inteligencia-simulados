package br.simulado.etec.tentativas.dto;

import com.fasterxml.jackson.annotation.JsonPropertyOrder;

@JsonPropertyOrder({ "letra", "texto" })
public record AlternativaDaTentativaResponse(String letra, String texto) {

}
