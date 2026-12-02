package br.simulado.etec.tentativas.service;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Configuração do job de expiração ({@code app.tentativas.expiracao.*}, D214), validada na subida: valor fora da faixa derruba a
 * aplicação com mensagem clara, em vez de um job que roda a cada milissegundo ou nunca.
 *
 * @param ativa liga e desliga o agendamento (ligado no yml real e desligado no de teste, onde o teste chama o método direto)
 * @param intervalo tempo entre o fim de uma execução e o começo da seguinte: de 10 segundos a 1 hora; padrão 1 minuto (D88)
 * @param lote o máximo de tentativas que UMA execução expira: de 1 a 1000; padrão 200. O que passar disso fica para a execução
 * seguinte
 */
@ConfigurationProperties("app.tentativas.expiracao")
public record ExpiracaoProperties(@DefaultValue("true") boolean ativa, @DefaultValue("PT1M") Duration intervalo,
		@DefaultValue("200") int lote) {

	public static final Duration INTERVALO_MINIMO = Duration.ofSeconds(10);

	public static final Duration INTERVALO_MAXIMO = Duration.ofHours(1);

	public static final int LOTE_MAXIMO = 1000;

	public ExpiracaoProperties {
		if (intervalo == null || intervalo.compareTo(INTERVALO_MINIMO) < 0 || intervalo.compareTo(INTERVALO_MAXIMO) > 0) {
			throw new IllegalArgumentException(
					"app.tentativas.expiracao.intervalo precisa ser uma duração de 10 segundos a 1 hora (por exemplo PT1M).");
		}
		if (lote < 1 || lote > LOTE_MAXIMO) {
			throw new IllegalArgumentException("app.tentativas.expiracao.lote precisa ser um inteiro de 1 a " + LOTE_MAXIMO + ".");
		}
	}

}
