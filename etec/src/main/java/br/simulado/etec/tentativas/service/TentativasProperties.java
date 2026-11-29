package br.simulado.etec.tentativas.service;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Configuração das tentativas ({@code app.tentativas.*}), validada na subida.
 *
 * @param toleranciaSegundos quanto depois do prazoEm a tentativa ainda não está vencida (D5, D16, D198): padrão 3, de 0 a 30
 */
@ConfigurationProperties("app.tentativas")
public record TentativasProperties(@DefaultValue("3") int toleranciaSegundos) {

	public static final int TOLERANCIA_MAXIMA_EM_SEGUNDOS = 30;

	public TentativasProperties {
		if (toleranciaSegundos < 0 || toleranciaSegundos > TOLERANCIA_MAXIMA_EM_SEGUNDOS) {
			throw new IllegalArgumentException(
					"app.tentativas.tolerancia-segundos precisa ser um inteiro de 0 a " + TOLERANCIA_MAXIMA_EM_SEGUNDOS + ".");
		}
	}

	public Duration tolerancia() {
		return Duration.ofSeconds(toleranciaSegundos);
	}

}
