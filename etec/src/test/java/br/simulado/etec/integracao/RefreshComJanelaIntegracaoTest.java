package br.simulado.etec.integracao;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;

import br.simulado.etec.auth.service.SessaoService;
import br.simulado.etec.shared.security.limite.RelogioDeTeste;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import io.restassured.response.Response;

/**
 * O refresh com janela de reaproveitamento (tabela B3 do plano, Q1 a Q13) contra MySQL REAL e HTTP real, no contexto PRÓPRIO
 * da aplicação com o relógio de teste (muda o relógio da aplicação e o do JWT) e a janela LIGADA em PT30S; o contexto
 * compartilhado dos demais testes segue em PT0S. Um contexto para a classe; cada teste cria o próprio aluno.
 */
class RefreshComJanelaIntegracaoTest {

	private static final Instant INICIO = Instant.parse("2026-11-23T10:00:00Z");

	private static final RelogioDeTeste RELOGIO = new RelogioDeTeste(INICIO);

	private static String schema;

	private static AppDeLimite app;

	private static JdbcTemplate jdbc;

	@BeforeAll
	static void subir() throws SQLException {
		schema = AppDeLimite.novoSchema();
		app = AppDeLimite.iniciar(schema, RELOGIO, true, "--app.sessoes.janela-de-reaproveitamento=PT30S");
		jdbc = app.jdbc();
	}

	@AfterAll
	static void descer() throws SQLException {
		app.close();
		try (Connection root = DriverManager.getConnection(AbstractIntegrationTest.MYSQL.getJdbcUrl(), "root",
				AbstractIntegrationTest.MYSQL.getPassword()); Statement comando = root.createStatement()) {
			comando.execute("DROP DATABASE " + schema);
		}
	}

	// ----- apoio -----

	private record Tokens(String access, String refresh) {
	}

	private static Tokens entrar(String email) {
		Response r = app.signin(email, AppDeLimite.SENHA_DO_ALUNO);
		r.then().statusCode(200);
		return new Tokens(r.jsonPath().getString("accessToken"), r.jsonPath().getString("refreshToken"));
	}

	private static Response refresh(String refresh) {
		return app.http().body("{\"refreshToken\":\"" + refresh + "\"}").post("/api/v1/auth/refresh");
	}

	private static Tokens rotacionar(String refresh) {
		Response r = refresh(refresh);
		r.then().statusCode(200);
		return new Tokens(r.jsonPath().getString("accessToken"), r.jsonPath().getString("refreshToken"));
	}

	private static void logout(String refresh) {
		app.http().body("{\"refreshToken\":\"" + refresh + "\"}").post("/api/v1/auth/logout").then().statusCode(204);
	}

	private static int statusDoMe(String access) {
		return app.http().header("Authorization", "Bearer " + access).get("/api/v1/me").statusCode();
	}

	private static long ativos(String email) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token r JOIN usuario u ON u.id = r.usuario_id "
				+ "WHERE u.email = ? AND r.revogado_em IS NULL", Long.class, email);
	}

	private static int versao(String email) {
		return jdbc.queryForObject("SELECT versao_token FROM usuario WHERE email = ?", Integer.class, email);
	}

	/** O jti (texto UUID em minúsculas) do refresh, lido do próprio token (payload do JWT). */
	private static String jtiDe(String refresh) {
		String payload = new String(java.util.Base64.getUrlDecoder().decode(refresh.split("\\.")[1]),
				java.nio.charset.StandardCharsets.UTF_8);
		java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"jti\"\\s*:\\s*\"([^\"]+)\"").matcher(payload);
		assertThat(m.find()).isTrue();
		return m.group(1).toLowerCase();
	}

	private static Map<String, Object> linha(String jti) {
		return jdbc.queryForMap("SELECT LOWER(BIN_TO_UUID(jti)) AS jti, motivo_revogacao AS motivo, revogado_em, reaproveitado_em, "
				+ "LOWER(BIN_TO_UUID(substituido_por_jti)) AS sucessor FROM refresh_token WHERE jti = UUID_TO_BIN(?)", jti);
	}

	private static void assertTudoRevogadoPorReuso(String email, int versaoAntes) {
		assertThat(ativos(email)).as("o REUSO revoga todos os refresh do usuário").isZero();
		assertThat(versao(email)).as("e sobe a versão do token").isEqualTo(versaoAntes + 1);
	}

	// ----- a janela -----

	@ParameterizedTest
	@ValueSource(ints = { 0, 29, 30 })
	void deve_reaproveitar_o_refresh_ja_rotacionado_ate_a_janela_inclusive(int segundos) {
		String email = app.criarAluno();
		Tokens t0 = entrar(email);
		Tokens t1 = rotacionar(t0.refresh());
		int versaoAntes = versao(email);

		RELOGIO.avancar(Duration.ofSeconds(segundos));
		Tokens t2 = rotacionar(t0.refresh());

		assertThat(t2.refresh()).as("o par novo é diferente").isNotEqualTo(t1.refresh()).isNotEqualTo(t0.refresh());
		assertThat(t2.access()).isNotEqualTo(t1.access());
		assertThat(ativos(email)).as("depois do reaproveitamento o usuário tem UM refresh ativo").isEqualTo(1);
		assertThat(versao(email)).as("a versão do token NÃO sobe no reaproveitamento").isEqualTo(versaoAntes);
		assertThat(statusDoMe(t0.access())).as("o access do par antigo continua valendo").isEqualTo(200);
		assertThat(statusDoMe(t2.access())).isEqualTo(200);

		Map<String, Object> l0 = linha(jtiDe(t0.refresh()));
		Map<String, Object> l1 = linha(jtiDe(t1.refresh()));
		Map<String, Object> l2 = linha(jtiDe(t2.refresh()));
		assertThat(l0.get("motivo")).isEqualTo("ROTACAO");
		assertThat(l0.get("reaproveitado_em")).as("reaproveitado_em gravado em T0").isNotNull();
		assertThat(l0.get("sucessor")).as("T0 aponta T1").isEqualTo(jtiDe(t1.refresh()));
		assertThat(l1.get("motivo")).as("T1 foi substituído por reaproveitamento").isEqualTo("REAPROVEITAMENTO");
		assertThat(l1.get("reaproveitado_em")).isNull();
		assertThat(l1.get("sucessor")).as("T1 aponta T2").isEqualTo(jtiDe(t2.refresh()));
		assertThat(l2.get("motivo")).as("T2 é a linha viva").isNull();
		assertThat(l2.get("sucessor")).isNull();
	}

	@Test
	void deve_dar_401_e_revogar_tudo_a_31_segundos() {
		String email = app.criarAluno();
		Tokens t0 = entrar(email);
		Tokens t1 = rotacionar(t0.refresh());
		int versaoAntes = versao(email);

		RELOGIO.avancar(Duration.ofSeconds(31));

		assertThat(refresh(t0.refresh()).statusCode()).isEqualTo(401);
		assertTudoRevogadoPorReuso(email, versaoAntes);
		assertThat(refresh(t1.refresh()).statusCode()).as("o sucessor também foi revogado").isEqualTo(401);
	}

	// ----- Q10: o token substituído por reaproveitamento é REUSO -----

	@Test
	void deve_ser_reuso_apresentar_o_token_substituido_por_reaproveitamento_mesmo_dentro_da_janela() {
		String email = app.criarAluno();
		Tokens t0 = entrar(email);
		Tokens t1 = rotacionar(t0.refresh());
		Tokens t2 = rotacionar(t0.refresh()); // reaproveitamento: T1 passa a REAPROVEITAMENTO
		int versaoAntes = versao(email);

		assertThat(refresh(t1.refresh()).statusCode()).isEqualTo(401);

		assertTudoRevogadoPorReuso(email, versaoAntes);
		assertThat(refresh(t2.refresh()).statusCode()).as("T2 caiu junto").isEqualTo(401);
	}

	@Test
	void deve_detectar_o_ataque_de_alternancia_e_nao_deixar_ping_pong() {
		String email = app.criarAluno();
		Tokens t0 = entrar(email);
		Tokens legitimo = rotacionar(t0.refresh()); // T1, do usuário legítimo
		Tokens atacante = rotacionar(t0.refresh()); // o atacante, com T0 roubado, reaproveita: T2
		int versaoAntes = versao(email);

		// o legítimo, sem saber, apresenta T1: foi substituído, é REUSO e derruba os dois
		assertThat(refresh(legitimo.refresh()).statusCode()).isEqualTo(401);
		assertTudoRevogadoPorReuso(email, versaoAntes);

		// ninguém tem mais refresh: nem o atacante (T2), nem T0, nem T1; cada token valeu UMA vez
		assertThat(refresh(atacante.refresh()).statusCode()).isEqualTo(401);
		assertThat(refresh(t0.refresh()).statusCode()).isEqualTo(401);
		assertThat(refresh(legitimo.refresh()).statusCode()).isEqualTo(401);
		assertThat(ativos(email)).isZero();
	}

	@Test
	void deve_ser_reuso_o_segundo_reaproveitamento_do_mesmo_token() {
		String email = app.criarAluno();
		Tokens t0 = entrar(email);
		rotacionar(t0.refresh());
		rotacionar(t0.refresh()); // o único reaproveitamento de T0
		int versaoAntes = versao(email);

		assertThat(refresh(t0.refresh()).statusCode()).isEqualTo(401);

		assertTudoRevogadoPorReuso(email, versaoAntes);
	}

	@Test
	void deve_ser_reuso_quando_o_sucessor_ja_foi_usado() {
		String email = app.criarAluno();
		Tokens t0 = entrar(email);
		Tokens t1 = rotacionar(t0.refresh());
		rotacionar(t1.refresh()); // T1 já foi usado
		int versaoAntes = versao(email);

		assertThat(refresh(t0.refresh()).statusCode()).isEqualTo(401);

		assertTudoRevogadoPorReuso(email, versaoAntes);
	}

	@Test
	void deve_dar_so_401_sem_revogacao_em_massa_quando_o_sucessor_foi_encerrado_por_logout() {
		String email = app.criarAluno();
		Tokens outraSessao = entrar(email);
		Tokens t0 = entrar(email);
		Tokens t1 = rotacionar(t0.refresh());
		logout(t1.refresh());
		int versaoAntes = versao(email);
		long ativosAntes = ativos(email);

		assertThat(refresh(t0.refresh()).statusCode()).isEqualTo(401);

		assertThat(ativos(email)).as("sem revogação em massa").isEqualTo(ativosAntes).isEqualTo(1);
		assertThat(versao(email)).isEqualTo(versaoAntes);
		assertThat(linha(jtiDe(t0.refresh())).get("reaproveitado_em")).as("o rollback desfez o reaproveitado_em de T0").isNull();
		assertThat(refresh(outraSessao.refresh()).statusCode()).as("a outra sessão segue viva").isEqualTo(200);
	}

	@Test
	void deve_nao_reaproveitar_a_linha_anterior_a_v17_sem_sucessor() {
		String email = app.criarAluno();
		Tokens t0 = entrar(email);
		rotacionar(t0.refresh());
		// simula a linha de antes da V17: rotacionada, sem sucessor
		jdbc.update("UPDATE refresh_token SET substituido_por_jti = NULL WHERE jti = UUID_TO_BIN(?)", jtiDe(t0.refresh()));
		int versaoAntes = versao(email);

		assertThat(refresh(t0.refresh()).statusCode()).isEqualTo(401);

		assertTudoRevogadoPorReuso(email, versaoAntes);
	}

	@Test
	void deve_deixar_o_refresh_de_outro_usuario_fora_do_reaproveitamento() {
		String ana = app.criarAluno();
		String beto = app.criarAluno();
		Tokens anaT0 = entrar(ana);
		Tokens anaT1 = rotacionar(anaT0.refresh());
		Tokens betoR0 = entrar(beto);
		rotacionar(betoR0.refresh());
		Tokens betoR2 = rotacionar(betoR0.refresh()); // reaproveitamento do Beto
		int versaoDaAna = versao(ana);

		assertThat(ativos(ana)).as("a cadeia da Ana não foi tocada").isEqualTo(1);
		assertThat(ativos(beto)).isEqualTo(1);
		assertThat(versao(ana)).isEqualTo(versaoDaAna);
		assertThat(linha(jtiDe(anaT1.refresh())).get("motivo")).isNull();
		assertThat(linha(jtiDe(anaT0.refresh())).get("reaproveitado_em")).isNull();
		assertThat(refresh(betoR2.refresh()).statusCode()).isEqualTo(200);
		assertThat(refresh(anaT1.refresh()).statusCode()).isEqualTo(200);
	}

	// ----- logs -----

	@Test
	void deve_logar_o_reaproveitamento_em_info_e_o_reuso_em_warn_sem_jti_token_email_nem_senha() {
		Logger logger = (Logger) LoggerFactory.getLogger(SessaoService.class);
		Level nivelAntes = logger.getLevel();
		ListAppender<ILoggingEvent> capturado = new ListAppender<>();
		capturado.start();
		logger.setLevel(Level.INFO);
		logger.addAppender(capturado);
		try {
			String email = app.criarAluno();
			Tokens t0 = entrar(email);
			Tokens t1 = rotacionar(t0.refresh());
			RELOGIO.avancar(Duration.ofSeconds(7));
			Tokens t2 = rotacionar(t0.refresh()); // reaproveitamento 7 s depois
			assertThat(refresh(t1.refresh()).statusCode()).isEqualTo(401); // REUSO (token substituído)

			List<ILoggingEvent> eventos = capturado.list;
			assertThat(eventos).filteredOn(e -> e.getLevel() == Level.INFO).extracting(ILoggingEvent::getFormattedMessage)
					.anySatisfy(m -> assertThat(m).startsWith("Refresh reaproveitado na janela").contains("7000 ms"));
			assertThat(eventos).filteredOn(e -> e.getLevel() == Level.WARN).extracting(ILoggingEvent::getFormattedMessage)
					.anySatisfy(m -> assertThat(m).contains("Refresh reutilizado").contains("token já substituído por reaproveitamento"));
			Long usuarioId = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", Long.class, email);
			assertThat(eventos).extracting(ILoggingEvent::getFormattedMessage).allSatisfy(m -> {
				assertThat(m).contains("usuário " + usuarioId);
				for (String proibido : List.of(t0.refresh(), t1.refresh(), t2.refresh(), t0.access(), t2.access(),
						jtiDe(t0.refresh()), jtiDe(t1.refresh()), jtiDe(t2.refresh()),
						jtiDe(t0.refresh()).replace("-", ""), email, AppDeLimite.SENHA_DO_ALUNO)) {
					assertThat(m).doesNotContain(proibido);
				}
			});
		}
		finally {
			logger.detachAppender(capturado);
			logger.setLevel(nivelAntes);
		}
	}

}
