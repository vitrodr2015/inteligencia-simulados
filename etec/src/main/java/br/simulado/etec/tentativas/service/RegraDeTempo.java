package br.simulado.etec.tentativas.service;

import java.time.Duration;
import java.time.Instant;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

import br.simulado.etec.tentativas.model.Tentativa;

/** As contas de tempo da tentativa, num lugar só. Todos os instantes já vêm truncados em milissegundos (D63). */
@Component
@EnableConfigurationProperties({ TentativasProperties.class, ExpiracaoProperties.class })
public class RegraDeTempo {

	private final Duration tolerancia;

	public RegraDeTempo(TentativasProperties propriedades) {
		this.tolerancia = propriedades.tolerancia();
	}

	/** Vencida só quando agora é DEPOIS de prazoEm mais a tolerância (D16): no limite exato ainda não está. */
	public boolean vencida(Tentativa tentativa, Instant agora) {
		return tentativa.getPrazoEm().isBefore(limiteDosPrazosVencidos(agora));
	}

	/**
	 * O instante ANTES do qual um prazoEm já está vencido: agora menos a tolerância. É a mesma conta de {@link #vencida}, escrita do
	 * outro lado (prazoEm mais tolerância antes de agora), para a varredura do job filtrar pelo índice sem repetir a regra (D212).
	 */
	public Instant limiteDosPrazosVencidos(Instant agora) {
		return agora.minus(tolerancia);
	}

	/**
	 * Segundos que faltam para o prazoEm, arredondados para BAIXO e nunca negativos (D196): vale 0 durante a tolerância (D16). Nulo
	 * quando a tentativa não está em andamento.
	 */
	public Long segundosRestantes(Tentativa tentativa, Instant agora) {
		if (!tentativa.emAndamento()) {
			return null;
		}
		return Math.max(0, Duration.between(agora, tentativa.getPrazoEm()).toSeconds());
	}

}
