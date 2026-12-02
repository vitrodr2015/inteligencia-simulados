package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.hibernate.exception.ConstraintViolationException;
import org.slf4j.LoggerFactory;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.PlatformTransactionManager;

import br.simulado.etec.assinatura.service.EntitlementsService;
import br.simulado.etec.catalogo.model.ProgramaDeProva;
import br.simulado.etec.catalogo.model.Prova;
import br.simulado.etec.catalogo.model.QuestaoVersao;
import br.simulado.etec.catalogo.service.ProvaService;
import br.simulado.etec.catalogo.service.QuestaoService;
import br.simulado.etec.shared.exception.CodigoErro;
import br.simulado.etec.shared.exception.ConflictException;
import br.simulado.etec.shared.exception.ResourceNotFoundException;
import br.simulado.etec.shared.programa.Programa;
import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.model.Resposta;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.model.TentativaEvento;
import br.simulado.etec.tentativas.model.TentativaQuestao;
import br.simulado.etec.tentativas.repository.RespostaRepository;
import br.simulado.etec.tentativas.repository.TentativaEventoRepository;
import br.simulado.etec.tentativas.repository.TentativaQuestaoRepository;
import br.simulado.etec.tentativas.repository.TentativaRepository;
import br.simulado.etec.usuarios.model.Papel;
import br.simulado.etec.usuarios.model.Usuario;
import br.simulado.etec.usuarios.service.UsuarioService;

/**
 * As fronteiras de MILISSEGUNDO com relógio fixo (Q21) e o que o serviço faz com as recusas dos índices únicos. As transações de
 * verdade, a trava e a concorrência são provadas no MySQL real, nos testes de integração.
 */
class TentativaServiceTest {

	private static final Instant PRAZO = Instant.parse("2026-11-29T15:00:00.000Z");

	private static final long USUARIO = 7L;

	private final TentativaRepository tentativas = mock(TentativaRepository.class);

	private final TentativaQuestaoRepository snapshot = mock(TentativaQuestaoRepository.class);

	private final TentativaEventoRepository eventos = mock(TentativaEventoRepository.class);

	private final RespostaRepository respostas = mock(RespostaRepository.class);

	private final EncerramentoDeTentativa encerramento = mock(EncerramentoDeTentativa.class);

	private final ProvaService provas = mock(ProvaService.class);

	private final QuestaoService questoes = mock(QuestaoService.class);

	private final UsuarioService usuarios = mock(UsuarioService.class);

	private final Clock relogio = mock(Clock.class);

	private final UsuarioAutenticado quem = new UsuarioAutenticado(UUID.randomUUID(), Papel.STUDENT);

	private final UUID provaId = UUID.randomUUID();

	private final Prova prova = new Prova(new ProgramaDeProva(Programa.ETEC, "ETEC"), "Prova", null, null, null, 180, 1, null);

	private final Tentativa aberta = new Tentativa(USUARIO, prova, PRAZO.minusSeconds(180 * 60), PRAZO);

	private TentativaService servico;

	@BeforeEach
	void preparar() {
		servico = new TentativaService(tentativas, snapshot, eventos, respostas, encerramento,
				new RegraDeTempo(new TentativasProperties(3)), provas, questoes, usuarios, mock(EntitlementsService.class),
				relogio, mock(PlatformTransactionManager.class));
		Usuario usuario = mock(Usuario.class);
		when(usuario.getId()).thenReturn(USUARIO);
		when(usuarios.buscarAtivoPorPublicId(quem.id())).thenReturn(Optional.of(usuario));
		when(provas.buscarPublicada(provaId)).thenReturn(Optional.of(prova));
		when(tentativas.buscarDoDono(aberta.getPublicId(), USUARIO)).thenReturn(Optional.of(aberta));
		when(tentativas.buscarDoDonoComTrava(aberta.getPublicId(), USUARIO)).thenReturn(Optional.of(aberta));
		when(snapshot.buscarSnapshot(aberta)).thenReturn(List.of());
	}

	private void agoraE(String deslocamentoDoPrazo) {
		when(relogio.instant()).thenReturn(PRAZO.plusMillis(Long.parseLong(deslocamentoDoPrazo)));
	}

	private static DataIntegrityViolationException violacaoDeUnicidade(String restricao) {
		return new DataIntegrityViolationException("duplicado", new ConstraintViolationException("duplicado",
				new SQLException("duplicado", "23000"), "insert", ConstraintViolationException.ConstraintKind.UNIQUE, restricao));
	}

	// ----- a fronteira da tolerância (D16, D85) -----

	@ParameterizedTest(name = "prazoEm{0} ms: expira = {1}")
	@CsvSource({ "-1, false", "0, false", "2999, false", "3000, false", "3001, true", "60000, true" })
	void deve_expirar_na_leitura_so_depois_do_prazo_mais_a_tolerancia(String deslocamento, boolean expira) {
		agoraE(deslocamento);

		servico.buscar(quem, aberta.getPublicId());

		verify(encerramento, expira ? times(1) : never()).expirar(any(), any());
		verify(tentativas, expira ? times(1) : never()).buscarDoDonoComTrava(any(), anyLong());
	}

	@Test
	void deve_ler_o_relogio_uma_vez_so_por_pedido_e_usar_o_mesmo_instante_no_encerramento() {
		agoraE("3001");

		servico.buscar(quem, aberta.getPublicId());

		verify(relogio, times(1)).instant();
		verify(encerramento).expirar(aberta, PRAZO.plusMillis(3001));
	}

	@Test
	void deve_truncar_o_instante_em_milissegundos() {
		when(relogio.instant()).thenReturn(PRAZO.plusMillis(3000).plusNanos(999_999));

		servico.buscar(quem, aberta.getPublicId());

		verify(encerramento, never()).expirar(any(), any());
	}

	@Test
	void deve_dar_409_no_inicio_sobre_a_aberta_ainda_no_limite_da_tolerancia_sem_expirar() {
		agoraE("3000");
		when(tentativas.buscarAberta(USUARIO, provaId)).thenReturn(Optional.of(aberta));

		assertThatThrownBy(() -> servico.iniciar(quem, provaId)).isInstanceOfSatisfying(ConflictException.class,
				erro -> assertThat(erro.getDetalhes()).containsEntry("tentativaId", aberta.getPublicId().toString()));

		verify(encerramento, never()).expirar(any(), any());
		verify(tentativas, never()).saveAndFlush(any());
	}

	// ----- a mesma fronteira ao salvar (D202, Q12) -----

	private final UUID questaoId = UUID.randomUUID();

	private TentativaQuestao questaoNoSnapshot() {
		QuestaoVersao versao = mock(QuestaoVersao.class);
		when(versao.getId()).thenReturn(11L);
		when(versao.getGabarito()).thenReturn("A");
		TentativaQuestao linha = new TentativaQuestao(aberta, versao, 1);
		when(snapshot.buscarDaQuestao(aberta, questaoId)).thenReturn(Optional.of(linha));
		when(questoes.carregarVersoes(List.of(11L))).thenReturn(List.of(versao));
		when(respostas.findByQuestao(linha)).thenReturn(Optional.empty());
		when(respostas.save(any())).thenAnswer(chamada -> chamada.getArgument(0));
		return linha;
	}

	@ParameterizedTest(name = "prazoEm{0} ms: grava")
	@CsvSource({ "-1", "0", "2999", "3000" })
	void deve_gravar_a_resposta_que_chega_ate_o_prazo_mais_a_tolerancia(String deslocamento) {
		agoraE(deslocamento);
		questaoNoSnapshot();

		assertThat(servico.responder(quem, aberta.getPublicId(), questaoId, "A", 5L))
				.isEqualTo(new RespostaSalva(questaoId, "A", 5L));

		ArgumentCaptor<Resposta> gravada = ArgumentCaptor.forClass(Resposta.class);
		verify(respostas).save(gravada.capture());
		assertThat(gravada.getValue().isAcertou()).isTrue();
		assertThat(gravada.getValue().getRespondidaEm()).isEqualTo(PRAZO.plusMillis(Long.parseLong(deslocamento)));
		verify(encerramento, never()).expirar(any(), any());
		verify(relogio, times(1)).instant();
	}

	@ParameterizedTest(name = "prazoEm{0} ms: 409")
	@CsvSource({ "3001", "60000" })
	void deve_expirar_e_dar_409_sem_gravar_a_resposta_que_chega_depois_da_tolerancia(String deslocamento) {
		agoraE(deslocamento);
		questaoNoSnapshot();
		Mockito.doAnswer(chamada -> {
			aberta.expirar(PRAZO, 0);
			return null;
		}).when(encerramento).expirar(any(), any());

		assertThatThrownBy(() -> servico.responder(quem, aberta.getPublicId(), questaoId, "A", null))
				.isInstanceOfSatisfying(ConflictException.class,
						erro -> assertThat(erro.getDetalhes()).containsEntry("motivo", "EXPIRADA"));

		verify(encerramento).expirar(aberta, PRAZO.plusMillis(Long.parseLong(deslocamento)));
		verify(respostas, never()).save(any());
		verify(relogio, times(1)).instant();
	}

	// ----- as recusas dos índices únicos -----

	@Test
	void deve_tratar_a_recusa_do_evento_repetido_como_ja_expirada_sem_erro() {
		agoraE("3001");
		// quem gravou o evento já confirmou o encerramento: a releitura o encontra (D211)
		Mockito.doAnswer(chamada -> {
			aberta.expirar(PRAZO, 0);
			throw violacaoDeUnicidade(TentativaEvento.UK_TIPO);
		}).when(encerramento).expirar(any(), any());

		assertThatCode(() -> servico.buscar(quem, aberta.getPublicId())).doesNotThrowAnyException();
	}

	@Test
	void deve_deixar_subir_outra_violacao_na_expiracao() {
		agoraE("3001");
		Mockito.doThrow(violacaoDeUnicidade("uk_outra_qualquer")).when(encerramento).expirar(any(), any());

		assertThatThrownBy(() -> servico.buscar(quem, aberta.getPublicId()))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void deve_pedir_para_repetir_quando_a_concorrente_ja_nao_esta_aberta_depois_da_recusa_do_indice() {
		agoraE("-1000");
		when(tentativas.buscarAberta(USUARIO, provaId)).thenReturn(Optional.empty());
		when(questoes.versoesPublicadas(prova)).thenThrow(violacaoDeUnicidade(Tentativa.UK_ABERTA));

		assertThatThrownBy(() -> servico.iniciar(quem, provaId)).isInstanceOf(CannotAcquireLockException.class);
	}

	// ----- D211: a recusa do índice do evento em QUALQUER cruzamento de tipos -----

	@ParameterizedTest(name = "restrição {0}")
	@ValueSource(strings = { TentativaEvento.UK_TIPO, TentativaEvento.UK_ENCERRAMENTO })
	void deve_reconhecer_os_dois_indices_do_evento_ao_expirar_na_leitura_quando_o_outro_encerrou(String restricao) {
		agoraE("3001");
		Mockito.doAnswer(chamada -> {
			aberta.finalizar(PRAZO.minusSeconds(5), 0);
			throw violacaoDeUnicidade(restricao);
		}).when(encerramento).expirar(any(), any());

		assertThatCode(() -> servico.buscar(quem, aberta.getPublicId())).doesNotThrowAnyException();
	}

	@ParameterizedTest(name = "restrição {0}")
	@ValueSource(strings = { TentativaEvento.UK_TIPO, TentativaEvento.UK_ENCERRAMENTO })
	void deve_devolver_o_encerramento_gravado_no_finalizar_quando_o_indice_cita_qualquer_dos_dois(String restricao) {
		agoraE("0");
		Mockito.doAnswer(chamada -> {
			aberta.expirar(PRAZO, 0);
			throw violacaoDeUnicidade(restricao);
		}).when(encerramento).finalizar(any(), any());

		ResumoDaTentativa resumo = servico.finalizar(quem, aberta.getPublicId());

		assertThat(resumo.tentativa().getStatus().name()).as("o que ficou gravado, e não o que este pedido tentou").isEqualTo("EXPIRADA");
	}

	@ParameterizedTest(name = "restrição {0}")
	@ValueSource(strings = { TentativaEvento.UK_TIPO, TentativaEvento.UK_ENCERRAMENTO })
	void deve_dar_409_com_o_motivo_do_que_ficou_gravado_no_put_quando_o_indice_cita_qualquer_dos_dois(String restricao) {
		agoraE("3001");
		questaoNoSnapshot();
		Mockito.doAnswer(chamada -> {
			aberta.finalizar(PRAZO.minusSeconds(5), 0);
			throw violacaoDeUnicidade(restricao);
		}).when(encerramento).expirar(any(), any());

		assertThatThrownBy(() -> servico.responder(quem, aberta.getPublicId(), questaoId, "A", null))
				.isInstanceOfSatisfying(ConflictException.class,
						erro -> assertThat(erro.getDetalhes()).containsEntry("motivo", "FINALIZADA"));
		verify(respostas, never()).save(any());
	}

	private List<ILoggingEvent> capturarLog(Runnable acao) {
		ch.qos.logback.classic.Logger logger = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(TentativaService.class);
		ListAppender<ILoggingEvent> lista = new ListAppender<>();
		lista.start();
		logger.addAppender(lista);
		try {
			acao.run();
		}
		finally {
			logger.detachAppender(lista);
		}
		return lista.list;
	}

	private void exigirUmLogDeErroDeInvarianteQuebrada(List<ILoggingEvent> log) {
		assertThat(log).filteredOn(evento -> evento.getLevel() == Level.ERROR).hasSize(1).first().satisfies(evento -> {
			assertThat(evento.getFormattedMessage()).contains("Invariante quebrada").contains(aberta.getPublicId().toString());
			// o log leva o id da tentativa e a causa, e nenhum dado pessoal (nem o usuário)
			assertThat(evento.getFormattedMessage()).doesNotContain(String.valueOf(quem.id()));
		});
	}

	/** O caso quebrado (só por SQL): o índice recusa e a tentativa continua em andamento. 500, com log de erro, em cada ponto. */
	@ParameterizedTest(name = "restrição {0}")
	@ValueSource(strings = { TentativaEvento.UK_TIPO, TentativaEvento.UK_ENCERRAMENTO })
	void deve_dar_erro_de_servidor_com_log_de_erro_ao_expirar_quando_o_indice_recusa_e_a_tentativa_continua_em_andamento(String restricao) {
		agoraE("3001");
		Mockito.doThrow(violacaoDeUnicidade(restricao)).when(encerramento).expirar(any(), any());

		List<ILoggingEvent> log = capturarLog(() -> assertThatThrownBy(() -> servico.buscar(quem, aberta.getPublicId()))
				.isInstanceOf(DataIntegrityViolationException.class));

		exigirUmLogDeErroDeInvarianteQuebrada(log);
	}

	@ParameterizedTest(name = "restrição {0}")
	@ValueSource(strings = { TentativaEvento.UK_TIPO, TentativaEvento.UK_ENCERRAMENTO })
	void deve_dar_erro_de_servidor_com_log_de_erro_no_finalizar_quando_o_indice_recusa_e_a_tentativa_continua_em_andamento(String restricao) {
		agoraE("0");
		Mockito.doThrow(violacaoDeUnicidade(restricao)).when(encerramento).finalizar(any(), any());

		List<ILoggingEvent> log = capturarLog(() -> assertThatThrownBy(() -> servico.finalizar(quem, aberta.getPublicId()))
				.isInstanceOf(DataIntegrityViolationException.class));

		exigirUmLogDeErroDeInvarianteQuebrada(log);
	}

	@ParameterizedTest(name = "restrição {0}")
	@ValueSource(strings = { TentativaEvento.UK_TIPO, TentativaEvento.UK_ENCERRAMENTO })
	void deve_dar_erro_de_servidor_com_log_de_erro_no_put_quando_o_indice_recusa_e_a_tentativa_continua_em_andamento(String restricao) {
		agoraE("3001");
		questaoNoSnapshot();
		Mockito.doThrow(violacaoDeUnicidade(restricao)).when(encerramento).expirar(any(), any());

		List<ILoggingEvent> log = capturarLog(() -> assertThatThrownBy(
				() -> servico.responder(quem, aberta.getPublicId(), questaoId, "A", null))
				.isInstanceOf(DataIntegrityViolationException.class));

		exigirUmLogDeErroDeInvarianteQuebrada(log);
		verify(respostas, never()).save(any());
	}

	// ----- finalizar: a fronteira da tolerância e o instante de chegada (D206, D207, Q12) -----

	@ParameterizedTest(name = "prazoEm{0} ms: finaliza")
	@CsvSource({ "-60000", "-1", "0", "2999", "3000" })
	void deve_finalizar_ate_o_prazo_mais_a_tolerancia_com_o_instante_de_chegada(String deslocamento) {
		agoraE(deslocamento);

		servico.finalizar(quem, aberta.getPublicId());

		verify(encerramento).finalizar(aberta, PRAZO.plusMillis(Long.parseLong(deslocamento)));
		verify(encerramento, never()).expirar(any(), any());
		verify(relogio, times(1)).instant();
	}

	@ParameterizedTest(name = "prazoEm{0} ms: expira")
	@CsvSource({ "3001", "60000" })
	void deve_expirar_e_nao_finalizar_o_pedido_que_chega_depois_da_tolerancia(String deslocamento) {
		agoraE(deslocamento);

		servico.finalizar(quem, aberta.getPublicId());

		verify(encerramento).expirar(aberta, PRAZO.plusMillis(Long.parseLong(deslocamento)));
		verify(encerramento, never()).finalizar(any(), any());
		verify(relogio, times(1)).instant();
	}

	@Test
	void deve_travar_a_tentativa_para_finalizar_e_nao_ler_sem_a_trava() {
		agoraE("0");

		servico.finalizar(quem, aberta.getPublicId());

		verify(tentativas).buscarDoDonoComTrava(aberta.getPublicId(), USUARIO);
		verify(tentativas, never()).buscarDoDono(any(), anyLong());
	}

	@Test
	void deve_devolver_a_ja_encerrada_sem_encerrar_de_novo() {
		aberta.finalizar(PRAZO.minusSeconds(5), 2);
		agoraE("60000");

		ResumoDaTentativa resumo = servico.finalizar(quem, aberta.getPublicId());

		assertThat(resumo.tentativa()).isSameAs(aberta);
		verify(encerramento, never()).finalizar(any(), any());
		verify(encerramento, never()).expirar(any(), any());
	}

	@Test
	void deve_dar_404_ao_finalizar_tentativa_que_nao_e_do_aluno_sem_encerrar_nada() {
		agoraE("0");
		UUID outra = UUID.randomUUID();
		when(tentativas.buscarDoDonoComTrava(outra, USUARIO)).thenReturn(Optional.empty());

		assertThatThrownBy(() -> servico.finalizar(quem, outra)).isInstanceOfSatisfying(ResourceNotFoundException.class,
				erro -> assertThat(erro.getCodigo()).isEqualTo(CodigoErro.TENTATIVA_NAO_ENCONTRADA));

		verify(encerramento, never()).finalizar(any(), any());
		verify(encerramento, never()).expirar(any(), any());
	}

	@Test
	void deve_ler_o_estado_gravado_quando_o_indice_recusa_o_evento_e_a_tentativa_ja_esta_fechada() {
		agoraE("0");
		Mockito.doAnswer(chamada -> {
			aberta.finalizar(PRAZO.minusSeconds(5), 0);
			throw violacaoDeUnicidade(TentativaEvento.UK_TIPO);
		}).when(encerramento).finalizar(any(), any());

		ResumoDaTentativa resumo = servico.finalizar(quem, aberta.getPublicId());

		assertThat(resumo.tentativa().getFinalizadaEm()).isEqualTo(PRAZO.minusSeconds(5));
	}

	@Test
	void deve_deixar_subir_a_recusa_do_indice_quando_a_tentativa_continua_em_andamento() {
		agoraE("0");
		Mockito.doThrow(violacaoDeUnicidade(TentativaEvento.UK_TIPO)).when(encerramento).finalizar(any(), any());

		assertThatThrownBy(() -> servico.finalizar(quem, aberta.getPublicId()))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void deve_deixar_subir_outra_violacao_no_finalizar() {
		agoraE("0");
		Mockito.doThrow(violacaoDeUnicidade("uk_outra_qualquer")).when(encerramento).finalizar(any(), any());

		assertThatThrownBy(() -> servico.finalizar(quem, aberta.getPublicId()))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	// ----- resultado: só encerrada (D210) -----

	@ParameterizedTest(name = "prazoEm{0} ms: ainda em andamento")
	@CsvSource({ "-60000", "-1", "0", "3000" })
	void deve_dar_409_em_andamento_no_resultado_sem_expirar_nada_ate_o_fim_da_tolerancia(String deslocamento) {
		agoraE(deslocamento);

		assertThatThrownBy(() -> servico.resultado(quem, aberta.getPublicId())).isInstanceOfSatisfying(ConflictException.class,
				erro -> {
					assertThat(erro.getCodigo()).isEqualTo(CodigoErro.TENTATIVA_EM_ANDAMENTO);
					assertThat(erro.getDetalhes()).as("nada da prova na recusa").isNullOrEmpty();
				});

		verify(encerramento, never()).expirar(any(), any());
		verify(tentativas, never()).buscarDoDonoComTrava(any(), anyLong());
		verify(snapshot, never()).buscarSnapshot(any());
	}

	@Test
	void deve_expirar_a_vencida_antes_de_decidir_o_resultado_com_o_instante_de_chegada() {
		agoraE("3001");
		Mockito.doAnswer(chamada -> {
			aberta.expirar(PRAZO, 0);
			return null;
		}).when(encerramento).expirar(any(), any());
		when(questoes.carregarVersoes(List.of())).thenReturn(List.of());
		when(respostas.buscarDaTentativa(aberta)).thenReturn(List.of());
		when(encerramento.pontuar(aberta)).thenReturn(new Pontuacao(0, 0, 0, 0, 0));

		ResultadoDaTentativa resultado = servico.resultado(quem, aberta.getPublicId());

		verify(encerramento).expirar(aberta, PRAZO.plusMillis(3001));
		verify(relogio, times(1)).instant();
		assertThat(resultado.itens()).isEmpty();
	}

}
