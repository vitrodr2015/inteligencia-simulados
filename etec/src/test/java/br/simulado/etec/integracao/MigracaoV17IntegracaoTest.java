package br.simulado.etec.integracao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * A migration V17 (janela de reaproveitamento do refresh: colunas {@code substituido_por_jti} e {@code reaproveitado_em}, o
 * motivo {@code REAPROVEITAMENTO} e o CHECK do reaproveitamento) contra MySQL REAL. Cada cenário usa um SCHEMA próprio dentro do
 * contêiner compartilhado, levado pelo Flyway até a versão pedida, porque o ponto é migrar sobre dados que já existiam; o
 * schema é apagado no fim. Nenhum contexto nem contêiner novo.
 */
class MigracaoV17IntegracaoTest extends AbstractIntegrationTest {

	private static final String CHECK_REAPROVEITADO = "ck_refresh_token_reaproveitado";

	private static final String CHECK_SUCESSOR = "ck_refresh_token_sucessor";

	private static final String CHECK_MOTIVO = "ck_refresh_token_motivo";

	private static final String CHECK_REVOGACAO = "ck_refresh_token_revogacao";

	private String schema;

	private JdbcTemplate banco;

	@BeforeEach
	void criarSchema() throws SQLException {
		schema = "etec_v17_" + sufixo();
		comoRoot("CREATE DATABASE " + schema + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
		banco = new JdbcTemplate(new DriverManagerDataSource(urlDoSchema(), "root", MYSQL.getPassword()));
	}

	@AfterEach
	void apagarSchema() throws SQLException {
		comoRoot("DROP DATABASE " + schema);
	}

	private static void comoRoot(String sql) throws SQLException {
		try (Connection root = DriverManager.getConnection(MYSQL.getJdbcUrl(), "root", MYSQL.getPassword());
				Statement comando = root.createStatement()) {
			comando.execute(sql);
		}
	}

	private String urlDoSchema() {
		return MYSQL.getJdbcUrl().replaceFirst("/etec(\\?|$)", "/" + schema + "$1");
	}

	private void migrarAte(String versao) {
		Flyway.configure().dataSource(urlDoSchema(), "root", MYSQL.getPassword()).locations("classpath:db/migration")
				.target(versao).load().migrate();
	}

	private long usuario() {
		banco.update("INSERT INTO usuario (public_id, nome, email, senha_hash, data_nascimento, aceite_termos_versao, papel, "
				+ "criado_em, atualizado_em) VALUES (UNHEX(REPLACE(UUID(), '-', '')), 'Aluno', ?, 'hash-falso', '2000-01-01', "
				+ "'v1', 'STUDENT', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", "aluno." + sufixo() + "@exemplo.invalid");
		return banco.queryForObject("SELECT MAX(id) FROM usuario", Long.class);
	}

	/** Uma linha do jeito que a V5 gravava (sem as colunas da V17). {@code motivo} nulo = ativa. */
	private void refreshAntigo(long usuario, String motivo) {
		banco.update("INSERT INTO refresh_token (jti, usuario_id, expira_em, revogado_em, motivo_revogacao, criado_em, "
				+ "atualizado_em) VALUES (UNHEX(REPLACE(UUID(), '-', '')), ?, '2030-01-01 00:00:00.000', "
				+ (motivo == null ? "NULL" : "UTC_TIMESTAMP(3)") + ", ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", usuario, motivo);
	}

	private int inserirComReaproveitado(long usuario, String revogadoEm, String motivo, String reaproveitadoEm) {
		return banco.update("INSERT INTO refresh_token (jti, usuario_id, expira_em, revogado_em, motivo_revogacao, "
				+ "reaproveitado_em, criado_em, atualizado_em) VALUES (UNHEX(REPLACE(UUID(), '-', '')), ?, "
				+ "'2030-01-01 00:00:00.000', " + revogadoEm + ", ?, " + reaproveitadoEm
				+ ", UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", usuario, motivo);
	}

	/** Uma linha com sucessor; {@code revogadoEm} e {@code motivo} nulos = linha ativa (só o 'NULL' literal vale para a data). */
	private int inserirComSucessor(long usuario, String revogadoEm, String motivo) {
		return banco.update("INSERT INTO refresh_token (jti, usuario_id, expira_em, revogado_em, motivo_revogacao, "
				+ "substituido_por_jti, criado_em, atualizado_em) VALUES (UNHEX(REPLACE(UUID(), '-', '')), ?, "
				+ "'2030-01-01 00:00:00.000', " + revogadoEm + ", ?, UNHEX(REPLACE(UUID(), '-', '')), "
				+ "UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", usuario, motivo);
	}

	private List<Map<String, Object>> linhasAntigas() {
		return banco.queryForList("SELECT id, HEX(jti) AS jti, usuario_id, expira_em, revogado_em, motivo_revogacao, criado_em, "
				+ "atualizado_em FROM refresh_token ORDER BY id");
	}

	private int checks(String nome) {
		return banco.queryForObject("SELECT COUNT(*) FROM information_schema.check_constraints "
				+ "WHERE constraint_schema = DATABASE() AND constraint_name = ?", Integer.class, nome);
	}

	private String definicaoDoCheck(String nome) {
		return banco.queryForObject("SELECT check_clause FROM information_schema.check_constraints "
				+ "WHERE constraint_schema = DATABASE() AND constraint_name = ?", String.class, nome);
	}

	@Test
	void deve_migrar_sobre_refresh_que_ja_existiam_sem_mudar_nenhuma_linha_e_com_as_colunas_novas_nulas() {
		migrarAte("16");
		long aluno = usuario();
		for (String motivo : new String[] { null, "ROTACAO", "LOGOUT", "REUSO", "TROCA_SENHA", "EXCLUSAO" }) {
			refreshAntigo(aluno, motivo);
		}
		List<Map<String, Object>> antes = linhasAntigas();
		assertThat(antes).hasSize(6);
		assertThat(checks(CHECK_REAPROVEITADO)).as("antes da V17 não há o CHECK novo").isZero();

		migrarAte("17");

		assertThat(linhasAntigas()).hasSize(6).usingRecursiveComparison().isEqualTo(antes);
		assertThat(banco.queryForList("SELECT substituido_por_jti, reaproveitado_em FROM refresh_token")).hasSize(6)
				.allSatisfy(linha -> assertThat(linha.values()).containsOnlyNulls());
		assertThat(checks(CHECK_REAPROVEITADO)).isEqualTo(1);
		assertThat(checks(CHECK_SUCESSOR)).isEqualTo(1);
		assertThat(checks(CHECK_MOTIVO)).as("o CHECK dos motivos foi recriado, uma só vez").isEqualTo(1);
		assertThat(checks(CHECK_REVOGACAO)).as("o CHECK da revogação continua").isEqualTo(1);
	}

	@Test
	void deve_criar_as_duas_colunas_anulaveis_com_o_tipo_certo() {
		migrarAte("17");

		List<Map<String, Object>> colunas = banco.queryForList("SELECT column_name AS nome, column_type AS tipo, is_nullable AS nulo "
				+ "FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'refresh_token' "
				+ "AND column_name IN ('substituido_por_jti', 'reaproveitado_em') ORDER BY column_name");
		assertThat(colunas).extracting(c -> c.get("nome") + ":" + c.get("tipo") + ":" + c.get("nulo"))
				.containsExactly("reaproveitado_em:datetime(3):YES", "substituido_por_jti:binary(16):YES");
	}

	@Test
	void deve_ter_o_check_dos_motivos_com_os_seis_valores() {
		migrarAte("17");

		assertThat(definicaoDoCheck(CHECK_MOTIVO)).contains("ROTACAO", "LOGOUT", "REUSO", "TROCA_SENHA", "EXCLUSAO",
				"REAPROVEITAMENTO");
	}

	@Test
	void deve_aceitar_o_motivo_novo_com_revogado_em_e_recusar_um_motivo_inventado() {
		migrarAte("17");
		long aluno = usuario();

		assertThatCode(() -> inserirComReaproveitado(aluno, "UTC_TIMESTAMP(3)", "REAPROVEITAMENTO", "NULL")).doesNotThrowAnyException();
		assertThatThrownBy(() -> inserirComReaproveitado(aluno, "UTC_TIMESTAMP(3)", "INVENTADO", "NULL"))
				.isInstanceOf(DataAccessException.class).hasMessageContaining(CHECK_MOTIVO);
		assertThat(banco.queryForObject("SELECT COUNT(*) FROM refresh_token", Integer.class)).isEqualTo(1);
	}

	@Test
	void deve_continuar_exigindo_revogado_em_junto_com_o_motivo_novo() {
		migrarAte("17");
		long aluno = usuario();

		assertThatThrownBy(() -> inserirComReaproveitado(aluno, "NULL", "REAPROVEITAMENTO", "NULL"))
				.isInstanceOf(DataAccessException.class).hasMessageContaining(CHECK_REVOGACAO);
	}

	@Test
	void deve_aceitar_reaproveitado_em_so_na_linha_rotacionada() {
		migrarAte("17");
		long aluno = usuario();

		assertThatCode(() -> inserirComReaproveitado(aluno, "UTC_TIMESTAMP(3)", "ROTACAO", "UTC_TIMESTAMP(3)"))
				.doesNotThrowAnyException();
		assertThat(banco.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE reaproveitado_em IS NOT NULL", Integer.class))
				.isEqualTo(1);
	}

	@ParameterizedTest
	@ValueSource(strings = { "LOGOUT", "REUSO", "TROCA_SENHA", "EXCLUSAO", "REAPROVEITAMENTO" })
	void deve_recusar_no_banco_reaproveitado_em_em_linha_que_nao_e_rotacao(String motivo) {
		migrarAte("17");
		long aluno = usuario();

		assertThatThrownBy(() -> inserirComReaproveitado(aluno, "UTC_TIMESTAMP(3)", motivo, "UTC_TIMESTAMP(3)"))
				.isInstanceOf(DataAccessException.class).hasMessageContaining(CHECK_REAPROVEITADO);
		assertThat(banco.queryForObject("SELECT COUNT(*) FROM refresh_token", Integer.class)).isZero();
	}

	@Test
	void deve_recusar_no_banco_reaproveitado_em_em_linha_ativa_por_insert_e_por_update() {
		migrarAte("17");
		long aluno = usuario();
		assertThatThrownBy(() -> inserirComReaproveitado(aluno, "NULL", "NULL", "UTC_TIMESTAMP(3)"))
				.isInstanceOf(DataAccessException.class);

		refreshAntigo(aluno, null);
		assertThatThrownBy(() -> banco.update("UPDATE refresh_token SET reaproveitado_em = UTC_TIMESTAMP(3)"))
				.isInstanceOf(DataAccessException.class).hasMessageContaining(CHECK_REAPROVEITADO);
		assertThat(banco.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE reaproveitado_em IS NOT NULL", Integer.class))
				.isZero();
	}

	@Test
	void deve_recusar_no_banco_sucessor_em_linha_ativa_por_insert_e_por_update() {
		migrarAte("17");
		long aluno = usuario();

		assertThatThrownBy(() -> inserirComSucessor(aluno, "NULL", null)).isInstanceOf(DataAccessException.class)
				.hasMessageContaining(CHECK_SUCESSOR);

		refreshAntigo(aluno, null);
		assertThatThrownBy(() -> banco.update("UPDATE refresh_token SET substituido_por_jti = UNHEX(REPLACE(UUID(), '-', ''))"))
				.isInstanceOf(DataAccessException.class).hasMessageContaining(CHECK_SUCESSOR);
		assertThat(banco.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE substituido_por_jti IS NOT NULL", Integer.class))
				.isZero();
	}

	@ParameterizedTest
	@ValueSource(strings = { "ROTACAO", "LOGOUT", "REUSO", "TROCA_SENHA", "EXCLUSAO", "REAPROVEITAMENTO" })
	void deve_aceitar_sucessor_em_linha_revogada_com_qualquer_motivo(String motivo) {
		migrarAte("17");
		long aluno = usuario();

		assertThatCode(() -> inserirComSucessor(aluno, "UTC_TIMESTAMP(3)", motivo)).doesNotThrowAnyException();
		assertThat(banco.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE substituido_por_jti IS NOT NULL", Integer.class))
				.isEqualTo(1);
	}

	@Test
	void deve_deixar_o_update_de_revogacao_em_massa_passar_em_linha_com_sucessor() {
		migrarAte("17");
		long aluno = usuario();
		inserirComSucessor(aluno, "UTC_TIMESTAMP(3)", "ROTACAO");
		refreshAntigo(aluno, null);

		assertThatCode(() -> banco.update("UPDATE refresh_token SET revogado_em = UTC_TIMESTAMP(3), motivo_revogacao = 'REUSO' "
				+ "WHERE usuario_id = ? AND revogado_em IS NULL", aluno)).doesNotThrowAnyException();
		assertThat(banco.queryForList("SELECT motivo_revogacao FROM refresh_token ORDER BY id")).extracting(l -> l.get("motivo_revogacao"))
				.containsExactly("ROTACAO", "REUSO");
	}

}
