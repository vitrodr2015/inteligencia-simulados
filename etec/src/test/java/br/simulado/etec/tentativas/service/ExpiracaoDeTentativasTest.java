package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.PlatformTransactionManager;

import br.simulado.etec.catalogo.model.ProgramaDeProva;
import br.simulado.etec.catalogo.model.Prova;
import br.simulado.etec.shared.programa.Programa;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.repository.TentativaRepository;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

/**
 * O que a varredura decide sozinha, com relógio fixo e repositório de mentira (D212, D213; Q21): um instante por execução, o limite
 * com a tolerância, o lote, uma transação por tentativa e a falha isolada. A trava de verdade, o SKIP LOCKED e as corridas são
 * provados no MySQL real, nos testes de integração.
 */
class ExpiracaoDeTentativasTest {

	private static final Instant AGORA = Instant.parse("2026-12-01T15:00:00.000Z");

	private final TentativaRepository tentativas = mock(TentativaRepository.class);

	private final EncerramentoDeTentativa encerramento = mock(EncerramentoDeTentativa.class);

	private final Clock relogio = mock(Clock.class);

	private final PlatformTransactionManager gerente = mock(PlatformTransactionManager.class);

	private final RegraDeTempo tempo = new RegraDeTempo(new TentativasProperties(3));

	private final Prova prova = new Prova(new ProgramaDeProva(Programa.ETEC, "ETEC"), "Prova", null, null, null, 180, 1, null);

	private final Tentativa vencida = new Tentativa(7L, prova, AGORA.minusSeconds(3 * 3600), AGORA.minusSeconds(3600));

	private ExpiracaoDeTentativas varredura(int lote) {
		when(relogio.instant()).thenReturn(AGORA);
		return new ExpiracaoDeTentativas(tentativas, encerramento, tempo, relogio,
				new ExpiracaoProperties(true, Duration.ofMinutes(1), lote), gerente);
	}

	private void candidatas(Long... ids) {
		when(tentativas.idsVencidas(any(), any())).thenReturn(List.of(ids));
		when(tentativas.buscarVencidaComTrava(anyLong(), any())).thenReturn(Optional.of(vencida));
	}

	@Test
	void deve_ler_o_relogio_uma_vez_por_execucao_e_usar_o_mesmo_instante_em_todas_as_tentativas() {
		ExpiracaoDeTentativas job = varredura(200);
		candidatas(1L, 2L, 3L);

		job.expirarVencidas();

		verify(relogio, times(1)).instant();
		verify(encerramento, times(3)).expirar(vencida, AGORA);
	}

	@Test
	void deve_truncar_o_instante_em_milissegundos() {
		ExpiracaoDeTentativas job = varredura(200);
		when(relogio.instant()).thenReturn(AGORA.plusNanos(999_999));
		candidatas(1L);

		job.expirarVencidas();

		verify(encerramento).expirar(vencida, AGORA);
	}

	@Test
	void deve_filtrar_pelo_limite_com_a_tolerancia_e_pedir_no_maximo_o_lote() {
		ExpiracaoDeTentativas job = varredura(7);
		candidatas(1L);

		job.expirarVencidas();

		ArgumentCaptor<Pageable> pagina = ArgumentCaptor.forClass(Pageable.class);
		verify(tentativas).idsVencidas(eq(AGORA.minusSeconds(3)), pagina.capture());
		assertThat(pagina.getValue().getPageSize()).as("o lote é o máximo por execução").isEqualTo(7);
		assertThat(pagina.getValue().getPageNumber()).isZero();
		// e a conferência sob a trava usa o MESMO limite, com a tolerância: nunca só o prazo
		verify(tentativas).buscarVencidaComTrava(1L, AGORA.minusSeconds(3));
	}

	@Test
	void deve_abrir_uma_transacao_para_a_leitura_e_uma_para_cada_tentativa() {
		ExpiracaoDeTentativas job = varredura(200);
		candidatas(1L, 2L, 3L, 4L);

		job.expirarVencidas();

		verify(gerente, times(1 + 4)).getTransaction(any());
		verify(gerente, times(1 + 4)).commit(any());
	}

	@Test
	void deve_seguir_com_as_outras_quando_uma_falha_e_contar_a_falha() {
		ExpiracaoDeTentativas job = varredura(200);
		candidatas(1L, 2L, 3L);
		doThrow(new IllegalStateException("falha de teste")).doNothing().when(encerramento).expirar(any(), any());

		ExpiracaoDeTentativas.Resumo resumo = job.expirarVencidas();

		assertThat(resumo).isEqualTo(new ExpiracaoDeTentativas.Resumo(3, 2, 0, 1));
		verify(encerramento, times(3)).expirar(any(), any());
		verify(gerente).rollback(any());
		verify(gerente, times(1 + 2)).commit(any());
	}

	@Test
	void deve_pular_sem_expirar_a_que_nao_vem_com_a_trava_ja_encerrada_ou_em_uso() {
		ExpiracaoDeTentativas job = varredura(200);
		when(tentativas.idsVencidas(any(), any())).thenReturn(List.of(1L, 2L));
		when(tentativas.buscarVencidaComTrava(eq(1L), any())).thenReturn(Optional.empty());
		when(tentativas.buscarVencidaComTrava(eq(2L), any())).thenReturn(Optional.of(vencida));
		doNothing().when(encerramento).expirar(any(), any());

		ExpiracaoDeTentativas.Resumo resumo = job.expirarVencidas();

		assertThat(resumo).isEqualTo(new ExpiracaoDeTentativas.Resumo(2, 1, 1, 0));
		verify(encerramento, times(1)).expirar(vencida, AGORA);
	}

	@Test
	void deve_nao_travar_nem_expirar_nada_quando_nao_ha_candidatas() {
		ExpiracaoDeTentativas job = varredura(200);
		when(tentativas.idsVencidas(any(), any())).thenReturn(List.of());

		ExpiracaoDeTentativas.Resumo resumo = job.expirarVencidas();

		assertThat(resumo).isEqualTo(new ExpiracaoDeTentativas.Resumo(0, 0, 0, 0));
		verify(tentativas, never()).buscarVencidaComTrava(anyLong(), any());
		verify(encerramento, never()).expirar(any(), any());
	}

	@Test
	void deve_logar_em_info_so_as_contagens_quando_houve_candidatas_e_nada_em_info_quando_nao_houve() {
		ExpiracaoDeTentativas job = varredura(200);
		ch.qos.logback.classic.Logger logger = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(ExpiracaoDeTentativas.class);
		ListAppender<ILoggingEvent> lista = new ListAppender<>();
		lista.start();
		logger.addAppender(lista);
		try {
			when(tentativas.idsVencidas(any(), any())).thenReturn(List.of());
			job.expirarVencidas();
			assertThat(lista.list).filteredOn(e -> e.getLevel() == Level.INFO).isEmpty();

			candidatas(1L, 2L);
			job.expirarVencidas();

			assertThat(lista.list).filteredOn(e -> e.getLevel() == Level.INFO).hasSize(1).first()
					.satisfies(e -> assertThat(e.getFormattedMessage()).contains("2 candidatas", "2 expiradas", "0 puladas", "0 falhas")
							.doesNotContain("7"));
		}
		finally {
			logger.detachAppender(lista);
		}
	}

	// ----- a varredura do PRÓPRIO usuário, para o histórico (Q18, D219) -----

	@Test
	void deve_buscar_so_as_candidatas_do_usuario_com_o_mesmo_limite_e_o_mesmo_lote_e_nunca_as_de_todos() {
		ExpiracaoDeTentativas job = varredura(9);
		when(tentativas.idsVencidasDoUsuario(anyLong(), any(), any())).thenReturn(List.of(1L, 2L));
		when(tentativas.buscarVencidaComTrava(anyLong(), any())).thenReturn(Optional.of(vencida));

		ExpiracaoDeTentativas.Resumo resumo = job.expirarVencidasDoUsuario(7L);

		ArgumentCaptor<Pageable> pagina = ArgumentCaptor.forClass(Pageable.class);
		verify(tentativas).idsVencidasDoUsuario(eq(7L), eq(AGORA.minusSeconds(3)), pagina.capture());
		assertThat(pagina.getValue().getPageSize()).isEqualTo(9);
		verify(tentativas, never()).idsVencidas(any(), any());
		assertThat(resumo).isEqualTo(new ExpiracaoDeTentativas.Resumo(2, 2, 0, 0));
	}

	@Test
	void deve_expirar_as_do_usuario_pelo_mesmo_metodo_com_um_instante_so_e_uma_transacao_por_tentativa() {
		ExpiracaoDeTentativas job = varredura(200);
		when(tentativas.idsVencidasDoUsuario(anyLong(), any(), any())).thenReturn(List.of(1L, 2L, 3L));
		when(tentativas.buscarVencidaComTrava(anyLong(), any())).thenReturn(Optional.of(vencida));

		job.expirarVencidasDoUsuario(7L);

		verify(relogio, times(1)).instant();
		verify(encerramento, times(3)).expirar(vencida, AGORA);
		verify(tentativas, times(3)).buscarVencidaComTrava(anyLong(), eq(AGORA.minusSeconds(3)));
		verify(gerente, times(1 + 3)).getTransaction(any());
	}

	@Test
	void deve_seguir_com_as_outras_do_usuario_quando_uma_falha() {
		ExpiracaoDeTentativas job = varredura(200);
		when(tentativas.idsVencidasDoUsuario(anyLong(), any(), any())).thenReturn(List.of(1L, 2L));
		when(tentativas.buscarVencidaComTrava(anyLong(), any())).thenReturn(Optional.of(vencida));
		doThrow(new IllegalStateException("falha de teste")).doNothing().when(encerramento).expirar(any(), any());

		assertThat(job.expirarVencidasDoUsuario(7L)).isEqualTo(new ExpiracaoDeTentativas.Resumo(2, 1, 0, 1));
	}

}
