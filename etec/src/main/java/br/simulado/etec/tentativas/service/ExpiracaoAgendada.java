package br.simulado.etec.tentativas.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Agenda a expiração das tentativas vencidas (D88, D214). O intervalo vem de {@code app.tentativas.expiracao.intervalo} (validado
 * na subida por {@link ExpiracaoProperties}). Só existe com {@code app.tentativas.expiracao.ativa=true} (ligada no yml real e
 * DESLIGADA no de teste, onde o teste chama {@link ExpiracaoDeTentativas#expirarVencidas()} direto). Falha da execução só vira
 * aviso: os pedidos ao vivo continuam expirando o que encontram. Com várias instâncias, cada uma roda a mesma varredura, e a
 * trava da tentativa com SKIP LOCKED decide quem expira cada uma (D213).
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(prefix = "app.tentativas.expiracao", name = "ativa", havingValue = "true", matchIfMissing = true)
public class ExpiracaoAgendada {

	private static final Logger LOG = LoggerFactory.getLogger(ExpiracaoAgendada.class);

	private final ExpiracaoDeTentativas expiracao;

	public ExpiracaoAgendada(ExpiracaoDeTentativas expiracao) {
		this.expiracao = expiracao;
	}

	@Scheduled(initialDelayString = "PT30S", fixedDelayString = "${app.tentativas.expiracao.intervalo}")
	public void expirar() {
		try {
			expiracao.expirarVencidas();
		}
		catch (RuntimeException e) {
			LOG.warn("A expiração agendada das tentativas falhou; os pedidos ao vivo continuam expirando o que encontram.", e);
		}
	}

}
