package br.simulado.etec.integracao;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;

import br.simulado.etec.auth.repository.RefreshTokenRepository;
import br.simulado.etec.usuarios.model.Papel;
import br.simulado.etec.usuarios.model.Usuario;

/**
 * Cada CONDIÇÃO dos três UPDATE condicionais da janela do refresh, no MySQL real e uma de cada vez. A lógica do
 * {@code SessaoService} tem camadas redundantes de propósito (por exemplo, "uma vez só" é garantido pelo reaproveitado_em E pelo
 * fato de o sucessor já ter sido revogado), então só o teste direto da consulta prova que cada condição, sozinha, está lá.
 */
class RefreshTokenReaproveitamentoRepositorioIntegracaoTest extends AbstractIntegrationTest {

	private static final Instant AGORA = Instant.parse("2026-12-01T12:00:00Z");

	private static final Duration JANELA = Duration.ofSeconds(30);

	private static final Instant LIMITE = AGORA.minus(JANELA);

	private static final DateTimeFormatter SQL = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS").withZone(ZoneOffset.UTC);

	@Autowired
	private RefreshTokenRepository refreshTokens;

	private Usuario usuario;

	private String ts(Instant instante) {
		return instante == null ? null : SQL.format(instante);
	}

	/** Insere uma linha; devolve o jti. {@code motivo} nulo = ativa (revogadoEm tem de ser nulo também). */
	private UUID linha(String motivo, Instant revogadoEm, UUID sucessor, Instant reaproveitadoEm, Instant expiraEm) {
		if (usuario == null) {
			usuario = criarUsuarioNoBanco(Papel.STUDENT);
		}
		UUID jti = UUID.randomUUID();
		jdbc.update("INSERT INTO refresh_token (jti, usuario_id, expira_em, revogado_em, motivo_revogacao, substituido_por_jti, "
				+ "reaproveitado_em, criado_em, atualizado_em) VALUES (UUID_TO_BIN(?), ?, ?, ?, ?, "
				+ (sucessor == null ? "NULL" : "UUID_TO_BIN('" + sucessor + "')") + ", ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))",
				jti.toString(), usuario.getId(), ts(expiraEm), ts(revogadoEm), motivo, ts(reaproveitadoEm));
		return jti;
	}

	private Map<String, Object> estado(UUID jti) {
		return jdbc.queryForMap("SELECT motivo_revogacao AS motivo, revogado_em IS NOT NULL AS revogado, reaproveitado_em IS NOT NULL AS "
				+ "reaproveitado, LOWER(BIN_TO_UUID(substituido_por_jti)) AS sucessor FROM refresh_token WHERE jti = UUID_TO_BIN(?)",
				jti.toString());
	}

	@AfterEach
	void apagar() {
		if (usuario != null) {
			jdbc.update("DELETE FROM refresh_token WHERE usuario_id = ?", usuario.getId());
		}
	}

	private static Instant vence() {
		return AGORA.plus(Duration.ofHours(1));
	}

	// ----- reaproveitarSeNaJanela -----

	@Test
	void deve_conceder_o_reaproveitamento_quando_rotacionado_dentro_da_janela_com_sucessor() {
		UUID t0 = linha("ROTACAO", AGORA.minusSeconds(5), UUID.randomUUID(), null, vence());

		assertThat(refreshTokens.reaproveitarSeNaJanela(t0, AGORA, LIMITE)).isEqualTo(1);

		assertThat(estado(t0)).containsEntry("reaproveitado", 1L).containsEntry("motivo", "ROTACAO");
	}

	@Test
	void deve_conceder_quando_a_rotacao_foi_exatamente_a_janela_atras() {
		UUID t0 = linha("ROTACAO", LIMITE, UUID.randomUUID(), null, vence());

		assertThat(refreshTokens.reaproveitarSeNaJanela(t0, AGORA, LIMITE)).as("exatamente a janela ainda vale").isEqualTo(1);
	}

	@ParameterizedTest
	@CsvSource({ "LOGOUT,5,true,false,true", "REAPROVEITAMENTO,5,true,false,true", "ROTACAO,5,true,true,true",
			"ROTACAO,5,false,false,true", "ROTACAO,31,true,false,true", "ROTACAO,5,true,false,false" })
	void deve_negar_o_reaproveitamento_quando_falta_uma_condicao(String motivo, long segundosAtras, boolean temSucessor,
			boolean jaReaproveitado, boolean naoVenceu) {
		Instant revogadoEm = AGORA.minusSeconds(segundosAtras);
		UUID t0 = linha(motivo, revogadoEm, temSucessor ? UUID.randomUUID() : null, jaReaproveitado ? revogadoEm.plusSeconds(1) : null,
				naoVenceu ? vence() : AGORA);

		assertThat(refreshTokens.reaproveitarSeNaJanela(t0, AGORA, LIMITE)).as(motivo + " " + segundosAtras + " s").isZero();
	}

	@Test
	void deve_negar_o_reaproveitamento_um_milissegundo_alem_da_janela_e_no_refresh_ativo() {
		UUID alem = linha("ROTACAO", LIMITE.minusMillis(1), UUID.randomUUID(), null, vence());
		UUID ativo = linha(null, null, null, null, vence());

		assertThat(refreshTokens.reaproveitarSeNaJanela(alem, AGORA, LIMITE)).isZero();
		assertThat(refreshTokens.reaproveitarSeNaJanela(ativo, AGORA, LIMITE)).isZero();
	}

	// ----- revogarSucessorSeAtivo -----

	@Test
	void deve_revogar_o_sucessor_ativo_com_o_motivo_novo_e_gravar_o_par_que_o_substituiu() {
		UUID t1 = linha(null, null, null, null, vence());
		UUID t2 = UUID.randomUUID();

		assertThat(refreshTokens.revogarSucessorSeAtivo(t1, AGORA, t2)).isEqualTo(1);

		assertThat(estado(t1)).containsEntry("motivo", "REAPROVEITAMENTO").containsEntry("revogado", 1L)
				.containsEntry("sucessor", t2.toString());
	}

	@Test
	void deve_negar_a_revogacao_do_sucessor_ja_usado_ou_vencido() {
		UUID usado = linha("ROTACAO", AGORA.minusSeconds(2), UUID.randomUUID(), null, vence());
		UUID encerrado = linha("LOGOUT", AGORA.minusSeconds(2), null, null, vence());
		UUID vencido = linha(null, null, null, null, AGORA);

		assertThat(refreshTokens.revogarSucessorSeAtivo(usado, AGORA, UUID.randomUUID())).isZero();
		assertThat(refreshTokens.revogarSucessorSeAtivo(encerrado, AGORA, UUID.randomUUID())).isZero();
		assertThat(refreshTokens.revogarSucessorSeAtivo(vencido, AGORA, UUID.randomUUID())).isZero();
		assertThat(estado(usado)).containsEntry("motivo", "ROTACAO");
		assertThat(estado(encerrado)).containsEntry("motivo", "LOGOUT");
	}

	// ----- revogarPorRotacao -----

	@Test
	void deve_revogar_por_rotacao_gravando_o_sucessor_no_mesmo_update() {
		UUID t0 = linha(null, null, null, null, vence());
		UUID t1 = UUID.randomUUID();

		assertThat(refreshTokens.revogarPorRotacao(t0, AGORA, t1)).isEqualTo(1);

		assertThat(estado(t0)).containsEntry("motivo", "ROTACAO").containsEntry("revogado", 1L).containsEntry("sucessor", t1.toString());
	}

	@Test
	void deve_negar_a_rotacao_do_refresh_ja_revogado_ou_vencido() {
		UUID revogado = linha("LOGOUT", AGORA.minusSeconds(2), null, null, vence());
		UUID vencido = linha(null, null, null, null, AGORA);

		assertThat(refreshTokens.revogarPorRotacao(revogado, AGORA, UUID.randomUUID())).isZero();
		assertThat(refreshTokens.revogarPorRotacao(vencido, AGORA, UUID.randomUUID())).isZero();
		assertThat(estado(revogado)).containsEntry("motivo", "LOGOUT").containsEntry("sucessor", null);
	}

}
