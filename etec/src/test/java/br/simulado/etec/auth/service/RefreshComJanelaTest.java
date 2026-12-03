package br.simulado.etec.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import br.simulado.etec.auth.dto.RefreshRequest;
import br.simulado.etec.auth.dto.TokensResponse;
import br.simulado.etec.auth.model.MotivoRevogacao;
import br.simulado.etec.auth.model.RefreshToken;
import br.simulado.etec.auth.repository.RefreshTokenRepository;
import br.simulado.etec.shared.exception.InvalidTokenException;
import br.simulado.etec.shared.security.JwtProperties;
import br.simulado.etec.shared.security.JwtTokenProvider;
import br.simulado.etec.shared.security.JwtTokenProvider.ClaimsDoToken;
import br.simulado.etec.shared.security.JwtTokenProvider.TipoToken;
import br.simulado.etec.shared.security.JwtTokenProvider.TokenEmitido;
import br.simulado.etec.shared.security.SegredoDeTeste;
import br.simulado.etec.shared.security.limite.LimiteDeTentativas;
import br.simulado.etec.shared.security.limite.RateLimitProperties;
import br.simulado.etec.usuarios.model.Papel;
import br.simulado.etec.usuarios.model.Usuario;
import br.simulado.etec.usuarios.service.UsuarioService;

/**
 * A regra do refresh com janela de reaproveitamento (tabela B3 do plano, Q1 a Q13), com Clock fixo e o repositório simulado:
 * um teste por linha da tabela, a fronteira do relógio, a janela desligada e a prova de que o REUSO só dispara a revogação em
 * massa nas linhas certas. O {@link SessaoService} é o REAL (o que se prova é a decisão dele); a atomicidade e a ordem dos locks
 * ficam para os testes de integração e de concorrência.
 */
@ExtendWith(MockitoExtension.class)
class RefreshComJanelaTest {

	private static final Instant AGORA = Instant.parse("2026-11-23T12:00:00Z");

	private static final Duration JANELA = Duration.ofSeconds(30);

	private static final Long USUARIO_ID = 7L;

	@Mock
	private RefreshTokenRepository repositorio;

	@Mock
	private UsuarioService usuarios;

	@Mock
	private PasswordEncoder encoder;

	@Mock
	private LimiteDeTentativas limite;

	@Mock
	private RateLimitProperties limites;

	private final JwtTokenProvider tokens = new JwtTokenProvider(
			new JwtProperties(SegredoDeTeste.gerar(), "etec-teste", Duration.ofMinutes(15), Duration.ofHours(24)),
			Clock.fixed(AGORA, ZoneOffset.UTC));

	private Usuario aluno;

	/** O refresh apresentado (T0), o seu sucessor (T1) e o par que o servidor emite no reaproveitamento (T2). */
	private TokenEmitido t0;

	private UUID jtiT0;

	private final UUID jtiT1 = UUID.randomUUID();

	@BeforeEach
	void montar() {
		lenient().when(encoder.encode(anyString())).thenReturn("{bcrypt}falso");
		aluno = new Usuario("Ana", "ana@exemplo.invalid", "{bcrypt}hash", LocalDate.of(2008, 5, 10), "v1", Papel.STUDENT);
		ReflectionTestUtils.setField(aluno, "id", USUARIO_ID);
		ReflectionTestUtils.setField(aluno, "publicId", UUID.randomUUID());
		t0 = tokens.emitir(TipoToken.REFRESH, aluno.getPublicId(), "STUDENT", aluno.getVersaoToken());
		jtiT0 = UUID.fromString(t0.jti());
		lenient().when(usuarios.buscarAtivoPorPublicId(aluno.getPublicId())).thenReturn(Optional.of(aluno));
	}

	private SessaoService sessoes(Duration janela) {
		return new SessaoService(repositorio, tokens, usuarios, Clock.fixed(AGORA, ZoneOffset.UTC), new SessoesProperties(janela));
	}

	private AuthService auth(SessaoService sessoes) {
		return new AuthService(usuarios, encoder, tokens, limite, limites, sessoes);
	}

	private ClaimsDoToken claimsDeT0() {
		return tokens.validar(t0.valor(), TipoToken.REFRESH);
	}

	/** Uma linha de refresh do banco: motivo nulo = ativa. */
	private RefreshToken linha(UUID jti, MotivoRevogacao motivo, Instant revogadoEm, UUID sucessor, Instant reaproveitadoEm) {
		RefreshToken r = new RefreshToken(jti, USUARIO_ID, AGORA.plus(Duration.ofHours(24)));
		ReflectionTestUtils.setField(r, "motivoRevogacao", motivo);
		ReflectionTestUtils.setField(r, "revogadoEm", revogadoEm);
		ReflectionTestUtils.setField(r, "substituidoPorJti", sucessor);
		ReflectionTestUtils.setField(r, "reaproveitadoEm", reaproveitadoEm);
		return r;
	}

	/** T0 já rotacionado há {@code atras}, com sucessor T1 e sem reaproveitamento anterior. */
	private void t0Rotacionado(Duration atras) {
		when(repositorio.findByJti(jtiT0))
				.thenReturn(Optional.of(linha(jtiT0, MotivoRevogacao.ROTACAO, AGORA.minus(atras), jtiT1, null)));
	}

	private void t1(MotivoRevogacao motivo) {
		// lenient: nas linhas em que o REUSO se decide antes (janela vencida, já reaproveitado) o filho nem é consultado
		lenient().when(repositorio.findByJti(jtiT1)).thenReturn(Optional.of(linha(jtiT1, motivo, motivo == null ? null : AGORA, null, null)));
	}

	private void verificarSemRevogacaoEmMassa() {
		verify(repositorio, never()).revogarTodosDoUsuario(anyLong(), any(), any());
		verify(usuarios, never()).incrementarVersaoDoToken(anyLong(), any());
	}

	private void verificarRevogacaoEmMassa() {
		verify(repositorio).revogarTodosDoUsuario(eq(USUARIO_ID), eq(AGORA), eq(MotivoRevogacao.REUSO));
		verify(usuarios).incrementarVersaoDoToken(eq(USUARIO_ID), eq(AGORA));
	}

	private void concederOReaproveitamento() {
		t0Rotacionado(Duration.ofSeconds(5));
		when(repositorio.reaproveitarSeNaJanela(eq(jtiT0), eq(AGORA), eq(AGORA.minus(JANELA)))).thenReturn(1);
		when(repositorio.revogarSucessorSeAtivo(eq(jtiT1), eq(AGORA), any(UUID.class))).thenReturn(1);
	}

	// ----- linha 1: ativo, rotação normal -----

	@Test
	void deve_rotacionar_normalmente_gravando_o_sucessor_no_mesmo_update_que_revoga_o_antigo() {
		when(repositorio.revogarPorRotacao(eq(jtiT0), eq(AGORA), any(UUID.class))).thenReturn(1);

		Optional<TokensResponse> par = sessoes(JANELA).rotacionar(claimsDeT0(), aluno);

		assertThat(par).isPresent();
		ArgumentCaptor<UUID> sucessor = ArgumentCaptor.forClass(UUID.class);
		ArgumentCaptor<RefreshToken> gravado = ArgumentCaptor.forClass(RefreshToken.class);
		verify(repositorio).revogarPorRotacao(eq(jtiT0), eq(AGORA), sucessor.capture());
		verify(repositorio).save(gravado.capture());
		assertThat(gravado.getValue().getJti()).as("o sucessor gravado é o jti do par emitido").isEqualTo(sucessor.getValue());
		assertThat(tokens.validar(par.get().refreshToken(), TipoToken.REFRESH).jti()).isEqualTo(sucessor.getValue().toString());
		verify(repositorio, never()).reaproveitarSeNaJanela(any(), any(), any());
		verify(repositorio, never()).revogarSucessorSeAtivo(any(), any(), any());
	}

	// ----- linha 2: reaproveitamento -----

	@Test
	void deve_reaproveitar_na_ordem_t0_depois_t1_depois_insere_t2_quando_tudo_confere() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);
		concederOReaproveitamento();

		Optional<TokensResponse> par = sessoes(JANELA).rotacionar(claimsDeT0(), aluno);

		assertThat(par).isPresent();
		ArgumentCaptor<UUID> t2 = ArgumentCaptor.forClass(UUID.class);
		ArgumentCaptor<RefreshToken> gravado = ArgumentCaptor.forClass(RefreshToken.class);
		InOrder ordem = inOrder(repositorio);
		ordem.verify(repositorio).reaproveitarSeNaJanela(eq(jtiT0), eq(AGORA), eq(AGORA.minus(JANELA)));
		ordem.verify(repositorio).revogarSucessorSeAtivo(eq(jtiT1), eq(AGORA), t2.capture());
		ordem.verify(repositorio).save(gravado.capture());
		assertThat(gravado.getValue().getJti()).as("T2 é o sucessor gravado em T1 e é o par devolvido").isEqualTo(t2.getValue());
		assertThat(tokens.validar(par.get().refreshToken(), TipoToken.REFRESH).jti()).isEqualTo(t2.getValue().toString());
	}

	@Test
	void deve_devolver_vazio_sem_gravar_nada_quando_o_reaproveitamento_de_t0_nao_vale() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);
		when(repositorio.reaproveitarSeNaJanela(any(), any(), any())).thenReturn(0);

		assertThat(sessoes(JANELA).rotacionar(claimsDeT0(), aluno)).isEmpty();

		verify(repositorio, never()).revogarSucessorSeAtivo(any(), any(), any());
		verify(repositorio, never()).save(any());
	}

	@Test
	void deve_devolver_vazio_sem_gravar_t2_quando_o_sucessor_ja_nao_esta_ativo() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);
		t0Rotacionado(Duration.ofSeconds(5));
		when(repositorio.reaproveitarSeNaJanela(any(), any(), any())).thenReturn(1);
		when(repositorio.revogarSucessorSeAtivo(any(), any(), any())).thenReturn(0);

		assertThat(sessoes(JANELA).rotacionar(claimsDeT0(), aluno)).isEmpty();

		verify(repositorio, never()).save(any());
	}

	@Test
	void deve_pedir_ao_banco_a_janela_exata_como_limite_inclusivo() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);

		sessoes(JANELA).rotacionar(claimsDeT0(), aluno);

		// o banco compara revogado_em >= limite: exatamente a janela AINDA vale; um milissegundo além não
		verify(repositorio).reaproveitarSeNaJanela(jtiT0, AGORA, AGORA.minus(JANELA));
	}

	@Test
	void deve_pedir_a_janela_configurada_e_nao_a_padrao() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);

		sessoes(Duration.ofSeconds(90)).rotacionar(claimsDeT0(), aluno);

		verify(repositorio).reaproveitarSeNaJanela(jtiT0, AGORA, AGORA.minus(Duration.ofSeconds(90)));
	}

	@Test
	void deve_devolver_vazio_sem_revogar_o_sucessor_nem_gravar_quando_a_linha_e_de_outro_usuario() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);
		when(repositorio.reaproveitarSeNaJanela(any(), any(), any())).thenReturn(1);
		RefreshToken doOutro = linha(jtiT0, MotivoRevogacao.ROTACAO, AGORA.minusSeconds(5), jtiT1, null);
		ReflectionTestUtils.setField(doOutro, "usuarioId", 99L);
		when(repositorio.findByJti(jtiT0)).thenReturn(Optional.of(doOutro));

		assertThat(sessoes(JANELA).rotacionar(claimsDeT0(), aluno)).isEmpty();

		verify(repositorio, never()).revogarSucessorSeAtivo(any(), any(), any());
		verify(repositorio, never()).save(any());
	}

	// ----- linhas 3 a 9: quem decide REUSO ou só 401 (foiRotacionado) -----

	@Test
	void deve_ser_reuso_quando_revogado_por_rotacao_fora_da_janela() {
		t0Rotacionado(JANELA.plusMillis(1));
		t1(null);

		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).isTrue();
	}

	@Test
	void deve_ser_reuso_quando_ja_foi_reaproveitado_dentro_da_janela() {
		when(repositorio.findByJti(jtiT0)).thenReturn(
				Optional.of(linha(jtiT0, MotivoRevogacao.ROTACAO, AGORA.minusSeconds(5), jtiT1, AGORA.minusSeconds(2))));
		t1(MotivoRevogacao.REAPROVEITAMENTO);

		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).isTrue();
	}

	@ParameterizedTest
	@EnumSource(value = MotivoRevogacao.class, names = { "ROTACAO", "REAPROVEITAMENTO" })
	void deve_ser_reuso_quando_o_sucessor_ja_foi_usado(MotivoRevogacao motivoDoFilho) {
		t0Rotacionado(Duration.ofSeconds(5));
		t1(motivoDoFilho);

		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).isTrue();
	}

	@ParameterizedTest
	@EnumSource(value = MotivoRevogacao.class, names = { "LOGOUT", "TROCA_SENHA", "REUSO", "EXCLUSAO" })
	void deve_ser_so_401_quando_o_sucessor_foi_encerrado_de_proposito(MotivoRevogacao motivoDoFilho) {
		t0Rotacionado(Duration.ofSeconds(5));
		t1(motivoDoFilho);

		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).isFalse();
	}

	@Test
	void deve_ser_reuso_quando_revogado_por_reaproveitamento_mesmo_dentro_da_janela_e_nunca_elegivel() {
		when(repositorio.findByJti(jtiT0)).thenReturn(
				Optional.of(linha(jtiT0, MotivoRevogacao.REAPROVEITAMENTO, AGORA.minusSeconds(1), UUID.randomUUID(), null)));

		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).isTrue();
	}

	@ParameterizedTest
	@EnumSource(value = MotivoRevogacao.class, names = { "LOGOUT", "TROCA_SENHA", "REUSO", "EXCLUSAO" })
	void deve_ser_so_401_quando_revogado_por_outro_motivo(MotivoRevogacao motivo) {
		when(repositorio.findByJti(jtiT0)).thenReturn(Optional.of(linha(jtiT0, motivo, AGORA.minusSeconds(1), null, null)));

		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).isFalse();
	}

	@Test
	void deve_ser_so_401_quando_o_token_e_desconhecido_ou_esta_ativo() {
		when(repositorio.findByJti(jtiT0)).thenReturn(Optional.empty());
		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).as("desconhecido").isFalse();

		when(repositorio.findByJti(jtiT0)).thenReturn(Optional.of(linha(jtiT0, null, null, null, null)));
		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).as("ativo (por exemplo, vencido)").isFalse();
	}

	@Test
	void deve_ser_reuso_quando_a_linha_rotacionada_nao_tem_sucessor_como_as_anteriores_a_v17() {
		when(repositorio.findByJti(jtiT0))
				.thenReturn(Optional.of(linha(jtiT0, MotivoRevogacao.ROTACAO, AGORA.minusSeconds(1), null, null)));

		assertThat(sessoes(JANELA).foiRotacionado(t0.jti())).isTrue();
	}

	// ----- fronteira do relógio -----

	@ParameterizedTest
	@CsvSource({ "-1,false", "0,false", "1,true" })
	void deve_marcar_janela_vencida_so_um_milissegundo_depois_do_limite(long msAlemDaJanela, boolean vencida) {
		t0Rotacionado(JANELA.plusMillis(msAlemDaJanela));
		t1(MotivoRevogacao.LOGOUT); // dentro da janela este filho dá "só 401"; fora, o REUSO vem antes de olhar o filho

		boolean reuso = sessoes(JANELA).foiRotacionado(t0.jti());

		assertThat(reuso).as("janela %+d ms", msAlemDaJanela).isEqualTo(vencida);
	}

	// ----- janela desligada (PT0S) -----

	@Test
	void deve_nao_reaproveitar_e_seguir_a_d134_pura_com_a_janela_desligada() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);
		SessaoService desligada = sessoes(Duration.ZERO);

		assertThat(desligada.rotacionar(claimsDeT0(), aluno)).isEmpty();
		verify(repositorio, never()).reaproveitarSeNaJanela(any(), any(), any());
		verify(repositorio, never()).revogarSucessorSeAtivo(any(), any(), any());

		t0Rotacionado(Duration.ofSeconds(1));
		t1(null);
		assertThat(desligada.foiRotacionado(t0.jti())).as("rotacionado, mesmo recente e com sucessor ativo: REUSO").isTrue();
	}

	// ----- o REUSO só dispara a revogação em massa nas linhas certas (AuthService + SessaoService reais) -----

	@Test
	void deve_responder_com_o_par_novo_e_sem_revogacao_em_massa_quando_o_reaproveitamento_e_concedido() {
		when(repositorio.revogarPorRotacao(any(), any(), any())).thenReturn(0);
		concederOReaproveitamento();

		TokensResponse resposta = auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor()));

		assertThat(resposta.refreshToken()).isNotEqualTo(t0.valor());
		verificarSemRevogacaoEmMassa();
	}

	@Test
	void deve_revogar_em_massa_e_dar_401_quando_a_janela_venceu() {
		t0Rotacionado(JANELA.plusMillis(1));

		assertThatThrownBy(() -> auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor())))
				.isExactlyInstanceOf(InvalidTokenException.class);
		verificarRevogacaoEmMassa();
	}

	@Test
	void deve_revogar_em_massa_e_dar_401_quando_o_sucessor_ja_foi_usado() {
		t0Rotacionado(Duration.ofSeconds(5));
		t1(MotivoRevogacao.ROTACAO);

		assertThatThrownBy(() -> auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor())))
				.isExactlyInstanceOf(InvalidTokenException.class);
		verificarRevogacaoEmMassa();
	}

	@Test
	void deve_revogar_em_massa_e_dar_401_quando_o_token_foi_substituido_por_reaproveitamento() {
		when(repositorio.findByJti(jtiT0)).thenReturn(
				Optional.of(linha(jtiT0, MotivoRevogacao.REAPROVEITAMENTO, AGORA.minusSeconds(1), UUID.randomUUID(), null)));

		assertThatThrownBy(() -> auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor())))
				.isExactlyInstanceOf(InvalidTokenException.class);
		verificarRevogacaoEmMassa();
	}

	@Test
	void deve_dar_so_401_sem_revogacao_em_massa_quando_o_sucessor_foi_encerrado_por_logout() {
		t0Rotacionado(Duration.ofSeconds(5));
		t1(MotivoRevogacao.LOGOUT);

		assertThatThrownBy(() -> auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor())))
				.isExactlyInstanceOf(InvalidTokenException.class);
		verificarSemRevogacaoEmMassa();
	}

	@Test
	void deve_dar_so_401_sem_revogacao_em_massa_quando_o_token_foi_revogado_por_logout_ou_e_desconhecido() {
		when(repositorio.findByJti(jtiT0))
				.thenReturn(Optional.of(linha(jtiT0, MotivoRevogacao.LOGOUT, AGORA.minusSeconds(1), null, null)));
		assertThatThrownBy(() -> auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor())))
				.isExactlyInstanceOf(InvalidTokenException.class);

		when(repositorio.findByJti(jtiT0)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor())))
				.isExactlyInstanceOf(InvalidTokenException.class);
		verificarSemRevogacaoEmMassa();
	}

	@Test
	void deve_revogar_em_massa_na_linha_sem_sucessor_anterior_a_v17_como_hoje() {
		when(repositorio.findByJti(jtiT0))
				.thenReturn(Optional.of(linha(jtiT0, MotivoRevogacao.ROTACAO, AGORA.minusSeconds(1), null, null)));

		assertThatThrownBy(() -> auth(sessoes(JANELA)).refresh(new RefreshRequest(t0.valor())))
				.isExactlyInstanceOf(InvalidTokenException.class);
		verificarRevogacaoEmMassa();
	}

}
