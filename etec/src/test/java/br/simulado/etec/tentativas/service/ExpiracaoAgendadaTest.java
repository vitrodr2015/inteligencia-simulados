package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

/** O agendador só chama a varredura e nunca deixa a falha dela escapar para o agendamento (D214). */
class ExpiracaoAgendadaTest {

	private final ExpiracaoDeTentativas expiracao = mock(ExpiracaoDeTentativas.class);

	private final ExpiracaoAgendada agendada = new ExpiracaoAgendada(expiracao);

	@Test
	void deve_chamar_a_varredura_uma_vez_por_disparo() {
		agendada.expirar();

		verify(expiracao, times(1)).expirarVencidas();
	}

	@Test
	void deve_so_avisar_no_log_quando_a_varredura_falha_e_nao_derrubar_o_agendamento() {
		when(expiracao.expirarVencidas()).thenThrow(new IllegalStateException("banco fora"));
		ch.qos.logback.classic.Logger logger = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(ExpiracaoAgendada.class);
		ListAppender<ILoggingEvent> lista = new ListAppender<>();
		lista.start();
		logger.addAppender(lista);
		try {
			assertThatCode(agendada::expirar).doesNotThrowAnyException();
		}
		finally {
			logger.detachAppender(lista);
		}

		assertThat(lista.list).filteredOn(e -> e.getLevel() == Level.WARN).hasSize(1);
	}

}
