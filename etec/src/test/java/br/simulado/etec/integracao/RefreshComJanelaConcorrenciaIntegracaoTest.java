package br.simulado.etec.integracao;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.locks.LockSupport;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import br.simulado.etec.auth.dto.TokensResponse;
import br.simulado.etec.auth.service.SessaoService;
import br.simulado.etec.shared.security.limite.RelogioDeTeste;
import br.simulado.etec.usuarios.service.UsuarioService;
import io.restassured.response.Response;

/**
 * Concorrência do refresh com janela contra MySQL REAL e HTTP real (várias rodadas por cenário, cada uma com um usuário novo):
 * dois reaproveitamentos do mesmo T0, reaproveitamento contra a rotação legítima de T1, reaproveitamento contra o logout de T1,
 * duas e três abas com o mesmo T0. No fim de CADA rodada, as invariantes são conferidas no banco: no máximo UM refresh ativo
 * por cadeia, {@code reaproveitado_em} só em linha ROTACAO, nenhum sucessor órfão. Um 503 RECURSO_OCUPADO por deadlock é
 * aceito SE bem formado (código e Retry-After); a chamada é repetida e a repetição tem de resolver. O resumo vai para
 * {@code target/refresh-janela-concorrencia.txt}.
 */
class RefreshComJanelaConcorrenciaIntegracaoTest {

	private static final int RODADAS = 30;

	/** O cenário C roda mais rodadas, com atraso aleatório no logout (Q17). */
	private static final int RODADAS_DO_LOGOUT = 100;

	private static final long ATRASO_MAXIMO_DO_LOGOUT_EM_NANOS = 12_000_000L;

	private static final RelogioDeTeste RELOGIO = new RelogioDeTeste(Instant.parse("2026-11-23T10:00:00Z"));

	private static String schema;

	private static AppDeLimite app;

	private static JdbcTemplate jdbc;

	private static final AtomicInteger OCUPADOS = new AtomicInteger();

	private static final Map<String, String> RESUMO = new LinkedHashMap<>();

	@BeforeAll
	static void subir() throws SQLException {
		schema = AppDeLimite.novoSchema();
		app = AppDeLimite.iniciar(schema, RELOGIO, true, "--app.sessoes.janela-de-reaproveitamento=PT30S");
		jdbc = app.jdbc();
	}

	@AfterAll
	static void descer() throws Exception {
		app.close();
		try (Connection root = DriverManager.getConnection(AbstractIntegrationTest.MYSQL.getJdbcUrl(), "root",
				AbstractIntegrationTest.MYSQL.getPassword()); Statement comando = root.createStatement()) {
			comando.execute("DROP DATABASE " + schema);
		}
		Path arquivo = Path.of("target", "refresh-janela-concorrencia.txt");
		Files.createDirectories(arquivo.getParent());
		Files.writeString(arquivo, String.join("\n", RESUMO.entrySet().stream().map(e -> e.getKey() + ": " + e.getValue()).toList())
				+ "\n503 RECURSO_OCUPADO observados (todos repetidos com sucesso): " + OCUPADOS.get() + "\n", StandardCharsets.UTF_8);
	}

	// ----- apoio -----

	private record Resultado(int status) {
	}

	private record Sessao(String email, long usuarioId, TokensResponse tokens) {
	}

	private static Sessao novaSessao() {
		String email = app.criarAluno();
		var usuario = app.contexto.getBean(UsuarioService.class).buscarPorEmail(email).orElseThrow();
		return new Sessao(email, usuario.getId(), app.contexto.getBean(SessaoService.class).iniciar(usuario));
	}

	private static Response postRefresh(String refresh) {
		return app.http().body("{\"refreshToken\":\"" + refresh + "\"}").post("/api/v1/auth/refresh");
	}

	private static Resultado definitivo(Supplier<Response> chamada) {
		for (int tentativa = 0; tentativa < 4; tentativa++) {
			Response r = chamada.get();
			if (r.statusCode() != 503) {
				return new Resultado(r.statusCode());
			}
			assertThat(r.jsonPath().getString("codigo")).as("o 503 é bem formado").isEqualTo("RECURSO_OCUPADO");
			assertThat(r.header("Retry-After")).isNotBlank();
			OCUPADOS.incrementAndGet();
		}
		throw new AssertionError("a repetição não resolveu o 503");
	}

	/** Roda as chamadas todas ao mesmo tempo (largada sincronizada) e devolve os resultados na mesma ordem. */
	private static List<Resultado> simultaneos(List<Supplier<Response>> chamadas) throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(chamadas.size());
		try {
			CountDownLatch largada = new CountDownLatch(1);
			List<Future<Resultado>> futuros = new ArrayList<>();
			for (Supplier<Response> chamada : chamadas) {
				futuros.add(pool.submit(() -> {
					largada.await();
					return definitivo(chamada);
				}));
			}
			largada.countDown();
			List<Resultado> resultados = new ArrayList<>();
			for (Future<Resultado> f : futuros) {
				resultados.add(f.get());
			}
			return resultados;
		}
		finally {
			pool.shutdownNow();
		}
	}

	private static long contar(List<Resultado> resultados, int status) {
		return resultados.stream().filter(r -> r.status() == status).count();
	}

	private static long ativos(long usuarioId) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE usuario_id = ? AND revogado_em IS NULL", Long.class,
				usuarioId);
	}

	private static int versao(long usuarioId) {
		return jdbc.queryForObject("SELECT versao_token FROM usuario WHERE id = ?", Integer.class, usuarioId);
	}

	private static boolean t0Reaproveitado(Sessao s) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE usuario_id = ? AND reaproveitado_em IS NOT NULL", Long.class,
				s.usuarioId()) > 0;
	}

	/** As invariantes de cada rodada, no banco: uma cadeia viva no máximo, reaproveitado_em só em ROTACAO, sem sucessor órfão. */
	private static void invariantes(Sessao s) {
		assertThat(ativos(s.usuarioId())).as("no máximo UM refresh ativo por cadeia").isLessThanOrEqualTo(1);
		assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE usuario_id = ? AND reaproveitado_em IS NOT NULL "
				+ "AND (motivo_revogacao IS NULL OR motivo_revogacao <> 'ROTACAO')", Long.class, s.usuarioId()))
				.as("reaproveitado_em só em linha ROTACAO").isZero();
		assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token r WHERE r.usuario_id = ? AND r.substituido_por_jti IS NOT NULL "
				+ "AND NOT EXISTS (SELECT 1 FROM refresh_token f WHERE f.jti = r.substituido_por_jti)", Long.class, s.usuarioId()))
				.as("nenhum sucessor órfão").isZero();
		assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE usuario_id = ? AND substituido_por_jti IS NOT NULL "
				+ "AND revogado_em IS NULL", Long.class, s.usuarioId())).as("sucessor só em linha revogada").isZero();
	}

	private static String refreshDoPar(Response r) {
		return r.jsonPath().getString("refreshToken");
	}

	/** T0 já rotacionado para T1 (por HTTP); devolve o refresh de T1. */
	private static String rotacionar(String refresh) {
		Response r = postRefresh(refresh);
		r.then().statusCode(200);
		return refreshDoPar(r);
	}

	private static void registrar(String cenario, int ok, int rejeitadas) {
		RESUMO.put(cenario, RODADAS + " rodadas; 200 no total: " + ok + ", 401 no total: " + rejeitadas);
	}

	// ----- cenários -----

	@Test
	void deve_deixar_exatamente_um_ganhar_quando_dois_reaproveitam_o_mesmo_t0_ao_mesmo_tempo() throws Exception {
		int ok = 0;
		int rej = 0;
		for (int rodada = 0; rodada < RODADAS; rodada++) {
			Sessao s = novaSessao();
			String t0 = s.tokens().refreshToken();
			rotacionar(t0);
			int versaoAntes = versao(s.usuarioId());

			List<Resultado> r = simultaneos(List.of(() -> postRefresh(t0), () -> postRefresh(t0)));

			assertThat(contar(r, 200)).as("exatamente um ganha (rodada %d)", rodada).isEqualTo(1);
			assertThat(contar(r, 401)).as("o outro vira REUSO").isEqualTo(1);
			assertThat(ativos(s.usuarioId())).as("o REUSO revogou tudo").isZero();
			assertThat(versao(s.usuarioId())).isEqualTo(versaoAntes + 1);
			assertThat(t0Reaproveitado(s)).isTrue();
			invariantes(s);
			ok += contar(r, 200);
			rej += contar(r, 401);
		}
		registrar("A: dois reaproveitamentos do mesmo T0", ok, rej);
	}

	@Test
	void deve_nao_deixar_estado_parcial_quando_o_reaproveitamento_corre_contra_a_rotacao_legitima_do_t1() throws Exception {
		int ok = 0;
		int rej = 0;
		for (int rodada = 0; rodada < RODADAS; rodada++) {
			Sessao s = novaSessao();
			String t0 = s.tokens().refreshToken();
			String t1 = rotacionar(t0);
			int versaoAntes = versao(s.usuarioId());

			List<Resultado> r = simultaneos(List.of(() -> postRefresh(t0), () -> postRefresh(t1)));

			assertThat(contar(r, 200)).as("exatamente um ganha (rodada %d)", rodada).isEqualTo(1);
			assertThat(contar(r, 401)).isEqualTo(1);
			assertThat(ativos(s.usuarioId())).as("quem perdeu é REUSO e revoga tudo").isZero();
			assertThat(versao(s.usuarioId())).isEqualTo(versaoAntes + 1);
			invariantes(s);
			ok += contar(r, 200);
			rej += contar(r, 401);
		}
		registrar("B: reaproveitamento de T0 contra rotação de T1", ok, rej);
	}

	@Test
	void deve_terminar_consistente_quando_o_reaproveitamento_corre_contra_o_logout_do_t1() throws Exception {
		int ok = 0;
		int rej = 0;
		int logoutGanhou = 0;
		for (int rodada = 0; rodada < RODADAS_DO_LOGOUT; rodada++) {
			Sessao s = novaSessao();
			String t0 = s.tokens().refreshToken();
			String t1 = rotacionar(t0);
			int versaoAntes = versao(s.usuarioId());

			// atraso aleatório e curto (0 a 12 ms, sem sleep fixo) só no logout, para o ponto de encontro variar de rodada a rodada
			long atrasoEmNanos = ThreadLocalRandom.current().nextLong(0, ATRASO_MAXIMO_DO_LOGOUT_EM_NANOS);
			List<Resultado> r = simultaneos(List.of(() -> postRefresh(t0), () -> {
				LockSupport.parkNanos(atrasoEmNanos);
				return app.http().body("{\"refreshToken\":\"" + t1 + "\"}").post("/api/v1/auth/logout");
			}));

			assertThat(r.get(1).status()).as("o logout é sempre 204").isEqualTo(204);
			assertThat(versao(s.usuarioId())).as("nenhum dos dois sobe a versão").isEqualTo(versaoAntes);
			if (r.get(0).status() == 200) {
				assertThat(ativos(s.usuarioId())).as("o reaproveitamento ganhou: T2 é o único vivo").isEqualTo(1);
				assertThat(t0Reaproveitado(s)).isTrue();
				ok++;
			}
			else {
				assertThat(r.get(0).status()).as("o logout ganhou: só 401, sem revogação em massa").isEqualTo(401);
				assertThat(ativos(s.usuarioId())).as("T1 foi encerrado por logout e não sobrou nada").isZero();
				assertThat(t0Reaproveitado(s)).as("o rollback desfez o reaproveitado_em").isFalse();
				rej++;
				logoutGanhou++;
			}
			invariantes(s);
		}
		// Os dois desfechos são CONTADOS e relatados, mas nenhum é exigido (evita teste instável); as invariantes valem em toda rodada.
		assertThat(ok + logoutGanhou).isEqualTo(RODADAS_DO_LOGOUT);
		RESUMO.put("C: reaproveitamento de T0 contra logout de T1", RODADAS_DO_LOGOUT + " rodadas; reaproveitamento ganhou " + ok
				+ ", logout ganhou " + logoutGanhou + " (" + rej + " respostas 401)");
	}

	@Test
	void deve_atender_as_duas_abas_com_o_mesmo_t0_e_deixar_um_refresh_ativo() throws Exception {
		int ok = 0;
		int rej = 0;
		for (int rodada = 0; rodada < RODADAS; rodada++) {
			Sessao s = novaSessao();
			String t0 = s.tokens().refreshToken();
			int versaoAntes = versao(s.usuarioId());

			List<Resultado> r = simultaneos(List.of(() -> postRefresh(t0), () -> postRefresh(t0)));

			assertThat(contar(r, 200)).as("as duas abas passam (rodada %d)", rodada).isEqualTo(2);
			assertThat(ativos(s.usuarioId())).as("uma cadeia viva").isEqualTo(1);
			assertThat(versao(s.usuarioId())).isEqualTo(versaoAntes);
			assertThat(t0Reaproveitado(s)).isTrue();
			invariantes(s);
			ok += contar(r, 200);
			rej += contar(r, 401);
		}
		registrar("D2: duas abas com o mesmo T0", ok, rej);
	}

	@Test
	void deve_mandar_a_terceira_aba_com_o_mesmo_t0_para_o_reuso() throws Exception {
		int ok = 0;
		int rej = 0;
		for (int rodada = 0; rodada < RODADAS; rodada++) {
			Sessao s = novaSessao();
			String t0 = s.tokens().refreshToken();
			int versaoAntes = versao(s.usuarioId());

			List<Resultado> r = simultaneos(List.of(() -> postRefresh(t0), () -> postRefresh(t0), () -> postRefresh(t0)));

			assertThat(contar(r, 200)).as("duas passam (rodada %d)", rodada).isEqualTo(2);
			assertThat(contar(r, 401)).as("a terceira é REUSO (comportamento documentado)").isEqualTo(1);
			assertThat(ativos(s.usuarioId())).isZero();
			assertThat(versao(s.usuarioId())).isEqualTo(versaoAntes + 1);
			invariantes(s);
			ok += contar(r, 200);
			rej += contar(r, 401);
		}
		registrar("D3: três abas com o mesmo T0", ok, rej);
	}

}
