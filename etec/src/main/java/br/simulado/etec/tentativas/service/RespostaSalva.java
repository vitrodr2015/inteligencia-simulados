package br.simulado.etec.tentativas.service;

import java.util.UUID;

/** Uma resposta salva como o serviço a entrega para fora: sem o acerto, que só o resultado mostra (D205). */
public record RespostaSalva(UUID questaoId, String alternativa, Long tempoGastoMs) {

}
