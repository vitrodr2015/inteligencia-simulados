package br.simulado.etec.auth.service;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Configuração das sessões ({@code app.sessoes.*}), validada na subida (a aplicação não sobe com valor inválido).
 *
 * @param janelaDeReaproveitamento quanto tempo depois de uma rotação o MESMO refresh ainda pode ser reaproveitado uma vez e devolver
 *        um par novo, sem revogação em massa (Q1 a Q3 da janela do refresh): padrão 30 s; {@code PT0S} desliga (volta à D134
 *        pura); no máximo 2 minutos. A lógica que usa este valor entra nas etapas seguintes.
 */
@ConfigurationProperties("app.sessoes")
public record SessoesProperties(@DefaultValue("PT30S") Duration janelaDeReaproveitamento) {

	/** O teto da janela (Q2). */
	public static final Duration JANELA_MAXIMA = Duration.ofMinutes(2);

	public SessoesProperties {
		if (janelaDeReaproveitamento == null || janelaDeReaproveitamento.isNegative()
				|| janelaDeReaproveitamento.compareTo(JANELA_MAXIMA) > 0) {
			throw new IllegalArgumentException("app.sessoes.janela-de-reaproveitamento precisa ser uma duração de PT0S (desliga) a "
					+ JANELA_MAXIMA + " (por exemplo PT30S).");
		}
	}

	/** A janela está ligada? ({@code PT0S} desliga.) */
	public boolean ligada() {
		return !janelaDeReaproveitamento.isZero();
	}

}
