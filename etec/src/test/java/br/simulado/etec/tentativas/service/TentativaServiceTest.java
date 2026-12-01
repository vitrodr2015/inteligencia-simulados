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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
import br.simulado.etec.shared.exception.ConflictException;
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
		Mockito.doThrow(violacaoDeUnicidade(TentativaEvento.UK_TIPO)).when(encerramento).expirar(any(), any());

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

}
