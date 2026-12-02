package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;

import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * Concorrência da tentativa no MySQL real. Uma outra conexão segura uma linha para os pedidos entrarem na fila: assim a disputa
 * acontece sempre, e não só quando o acaso ajuda.
 */
class TentativaConcorrenciaIntegracaoTest extends AbstractTentativaIntegrationTest {

	private static List<Integer> statusDe(List<Response> respostas) {
		return respostas.stream().map(Response::statusCode).sorted().toList();
	}

	private void travarTentativa(Connection conexao, String tentativa) throws Exception {
		executar(conexao, "SELECT id FROM tentativa WHERE id = " + idInternoDaTentativa(tentativa) + " FOR UPDATE");
	}

	/**
	 * O 503 RECURSO_OCUPADO com Retry-After: 5 é a resposta PREVISTA do contrato para o deadlock do InnoDB e para a espera de trava
	 * estourada (D176), e o serviço NÃO repete sozinho. O corpo e o cabeçalho têm de ser exatamente os do contrato: um 503 sem
	 * Retry-After, ou com outro código, é defeito, e não passa.
	 */
	private static void exigirOcupadoBemFormado(Response ocupada) {
		verificarErro(ocupada, 503, "Service Unavailable", "RECURSO_OCUPADO");
		assertThat(ocupada.header("Retry-After")).isEqualTo("5");
		// uma linha por ocorrência, para quem roda o teste em laço medir a taxa (sem isso o 503 aceito passaria em silêncio)
		System.out.println("503 PREVISTO ACEITO (RECURSO_OCUPADO com Retry-After: 5)");
	}

	/**
	 * Cada resposta de um início simultâneo é 201, 409 ou o 503 bem formado (nenhum outro 5xx). O pedido que levou 503 é REPETIDO,
	 * como o contrato manda o cliente fazer, e a repetição vale no lugar dele: quem chamar isto ainda confere, em cima do conjunto
	 * FINAL, que há exatamente uma criada e que todas as outras são 409 com o id dela (ou seja, a repetição de um 503 também tem de
	 * dar 201 ou 409, e não outro 503).
	 */
	private List<Response> repetirOsIniciosQueLevaram503(List<Response> respostas, Usuario aluno, String prova) {
		List<Response> finais = new ArrayList<>();
		for (Response resposta : respostas) {
			assertThat(resposta.statusCode()).as("nenhum 5xx além do 503 previsto: %s", resposta.asString()).isIn(201, 409, 503);
			Response valida = resposta;
			if (resposta.statusCode() == 503) {
				exigirOcupadoBemFormado(resposta);
				valida = iniciar(aluno, prova);
			}
			finais.add(valida);
		}
		return finais;
	}

	/** Exatamente uma criada; todas as outras recebem o 409 com o id dela; nada além disso. */
	private void exigirUmaSoCriada(List<Response> respostas, Usuario aluno) {
		assertThat(statusDe(respostas)).as("status: %s", respostas.stream().map(Response::asString).toList())
				.containsOnly(201, 409).containsOnlyOnce(201);
		String criada = respostas.stream().filter(r -> r.statusCode() == 201).findFirst().orElseThrow().path("id");
		assertThat(respostas.stream().filter(r -> r.statusCode() == 409)).allSatisfy(recusada -> {
			assertThat((String) recusada.path("codigo")).isEqualTo("TENTATIVA_EM_ANDAMENTO");
			assertThat((String) recusada.path("detalhes.tentativaId")).isEqualTo(criada);
		});
		assertThat(abertasDe(aluno)).isEqualTo(1);
		assertThat(eventosDa(criada)).containsExactly("INICIADA");
	}

	/**
	 * Determinístico: a linha da PROVA fica travada por fora, então os dois pedidos passam pela consulta prévia (nenhum vê tentativa
	 * aberta) e param no INSERT, na chave estrangeira. Solta a trava, os dois inserem: só o índice único separa um do outro.
	 */
	@Test
	void deve_deixar_o_indice_unico_decidir_quando_dois_inicios_passam_juntos_pela_consulta_previa() throws Exception {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(2);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Response> respostas = new ArrayList<>();
		try (Connection outra = outraTransacao()) {
			travarProva(outra, prova);
			Future<Response> um = pool.submit(() -> iniciar(aluno, prova));
			Future<Response> dois = pool.submit(() -> iniciar(aluno, prova));
			esperarNaFilaDaTrava(2);
			outra.rollback();
			respostas.add(um.get(60, TimeUnit.SECONDS));
			respostas.add(dois.get(60, TimeUnit.SECONDS));
		}
		finally {
			pool.shutdownNow();
		}

		exigirUmaSoCriada(respostas, aluno);
		assertThat(tentativasDe(aluno)).isEqualTo(1);
	}

	/**
	 * Oito POSTs do mesmo aluno e prova ao mesmo tempo inserem no MESMO índice único (uk_tentativa_aberta). O InnoDB pode escolher um
	 * deles como vítima de deadlock, e então o 503 RECURSO_OCUPADO com Retry-After: 5 é uma resposta PREVISTA (D176; o plano da Sprint 3
	 * já avisava desse risco). O teste aceita o 503, mas só com o corpo e o cabeçalho certos, repetindo o pedido que o levou, e a rodada
	 * continua exigindo, no fim, UMA SÓ tentativa criada, todas as outras 409 com o id dela, uma só aberta e um só evento.
	 */
	@Test
	void deve_criar_uma_so_em_rodadas_de_oito_inicios_simultaneos() throws Exception {
		String subtopico = criarSubtopico();
		String prova = provaPublicadaCom(subtopico, 5);

		for (int rodada = 0; rodada < 6; rodada++) {
			Usuario aluno = novoAluno();
			List<Callable<Response>> pedidos = new ArrayList<>();
			for (int i = 0; i < 8; i++) {
				pedidos.add(() -> iniciar(aluno, prova));
			}

			exigirUmaSoCriada(repetirOsIniciosQueLevaram503(executarSimultaneamente(pedidos), aluno, prova), aluno);
		}
	}

	@Test
	void deve_gravar_um_so_evento_de_expiracao_quando_get_e_post_disputam_a_mesma_vencida() throws Exception {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(2);
		String antiga = iniciarId(aluno, prova);
		vencer(antiga);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		Response lida;
		Response criada;
		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, antiga);
			Future<Response> get = pool.submit(() -> ler(aluno, antiga));
			esperarNaFilaDaTrava(1);
			Future<Response> post = pool.submit(() -> iniciar(aluno, prova));
			esperarNaFilaDaTrava(2);
			outra.rollback();
			lida = get.get(60, TimeUnit.SECONDS);
			criada = post.get(60, TimeUnit.SECONDS);
		}
		finally {
			pool.shutdownNow();
		}

		assertThat(lida.statusCode()).as(lida.asString()).isEqualTo(200);
		assertThat((String) lida.path("status")).isEqualTo("EXPIRADA");
		assertThat(criada.statusCode()).as(criada.asString()).isEqualTo(201);
		assertThat(eventosDa(antiga)).containsExactly("INICIADA", "EXPIRADA");
		assertThat(abertasDe(aluno)).isEqualTo(1);
		assertThat(tentativasDe(aluno)).isEqualTo(2);
	}

	/**
	 * Quatro GETs e quatro POSTs sobre a MESMA vencida. A expiração da antiga muda a coluna gerada em_andamento, que está no índice
	 * único uk_tentativa_aberta, enquanto os POSTs inserem a nova no mesmo índice: o InnoDB pode escolher um dos pedidos como vítima
	 * de deadlock, e então o 503 RECURSO_OCUPADO com Retry-After: 5 é uma resposta PREVISTA (D176), para o GET e para o POST. O teste
	 * aceita o 503, mas só com o corpo e o cabeçalho certos, e repete o pedido que o levou (GET dá 200; POST dá 201 ou 409). Depois
	 * disso, TODAS as invariantes valem como antes: a antiga expirada com um só evento de expiração, uma só criada, as outras 409 com o
	 * id dela, uma só aberta, duas tentativas no total e a nota coerente. Se ele tivesse deixado a tentativa num estado errado, isto
	 * quebraria.
	 */
	@Test
	void deve_expirar_uma_vez_so_em_rodadas_de_leituras_e_inicios_simultaneos() throws Exception {
		String prova = provaPublicadaCom(3);

		for (int rodada = 0; rodada < 5; rodada++) {
			Usuario aluno = novoAluno();
			String antiga = iniciarId(aluno, prova);
			vencer(antiga);
			List<Callable<Response>> pedidos = new ArrayList<>();
			for (int i = 0; i < 4; i++) {
				pedidos.add(() -> ler(aluno, antiga));
				pedidos.add(() -> iniciar(aluno, prova));
			}

			List<Response> respostas = executarSimultaneamente(pedidos);

			// a ordem dos pedidos: os de índice par são GETs, e os de índice ímpar são POSTs
			List<Response> leituras = new ArrayList<>();
			List<Response> inicios = new ArrayList<>();
			for (int i = 0; i < respostas.size(); i++) {
				(i % 2 == 0 ? leituras : inicios).add(respostas.get(i));
			}
			// (a) e (c) nas leituras: nenhum 5xx além do 503 bem formado, e o GET repetido dá 200
			List<Response> leiturasFinais = new ArrayList<>();
			for (Response leitura : leituras) {
				assertThat(leitura.statusCode()).as("nenhum 5xx além do 503 previsto: %s", leitura.asString()).isIn(200, 503);
				Response valida = leitura;
				if (leitura.statusCode() == 503) {
					exigirOcupadoBemFormado(leitura);
					valida = ler(aluno, antiga);
				}
				leiturasFinais.add(valida);
			}
			// (b) as invariantes, com o conjunto final
			assertThat(leiturasFinais).as("os quatro GETs, repetidos se foi preciso").hasSize(4).allSatisfy(r -> {
				assertThat(r.statusCode()).as(r.asString()).isEqualTo(200);
				assertThat((String) r.path("status")).isEqualTo("EXPIRADA");
			});
			exigirUmaSoCriada(repetirOsIniciosQueLevaram503(inicios, aluno, prova), aluno);
			assertThat(eventosDa(antiga)).as("um só evento de encerramento da antiga").containsExactly("INICIADA", "EXPIRADA");
			assertThat(abertasDe(aluno)).isEqualTo(1);
			assertThat(tentativasDe(aluno)).as("a antiga e a nova, e mais nenhuma").isEqualTo(2);
			Map<String, Object> linha = linhaDaTentativa(antiga);
			assertThat(linha.get("status")).isEqualTo("EXPIRADA");
			assertThat(linha.get("nota")).as("nota coerente: nenhuma resposta salva").isEqualTo(0);
			assertThat(linha.get("finalizada_em")).as("o fim é o prazo (D88)").isEqualTo(linha.get("prazo_em"));
		}
	}

	/**
	 * A prova da trava: quem expira confere o estado SOB a trava. Aqui outra transação segura a linha, finaliza a tentativa e
	 * confirma enquanto o GET espera. Com a trava, o GET acorda, vê FINALIZADA e não mexe. Sem ela, teria lido EM_ANDAMENTO antes
	 * e gravaria EXPIRADA por cima (atualização perdida).
	 */
	@Test
	void deve_respeitar_o_encerramento_que_outra_transacao_fez_enquanto_esperava_a_trava() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		vencer(id);
		ExecutorService pool = Executors.newSingleThreadExecutor();
		Response lida;
		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, id);
			Future<Response> get = pool.submit(() -> ler(aluno, id));
			esperarNaFilaDaTrava(1);
			executar(outra, "UPDATE tentativa SET status = 'FINALIZADA', finalizada_em = prazo_em, nota = 2 WHERE id = "
					+ idInternoDaTentativa(id));
			outra.commit();
			lida = get.get(60, TimeUnit.SECONDS);
		}
		finally {
			pool.shutdownNow();
		}

		assertThat(lida.statusCode()).as(lida.asString()).isEqualTo(200);
		assertThat((String) lida.path("status")).isEqualTo("FINALIZADA");
		assertThat((Integer) lida.path("nota")).isEqualTo(2);
		assertThat(statusDaTentativa(id)).isEqualTo("FINALIZADA");
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(2);
		assertThat(eventosDa(id)).containsExactly("INICIADA");
	}

	/**
	 * O caso QUEBRADO, no banco de verdade (D211): com um "expirada" gravado por SQL numa tentativa que continua em andamento, o
	 * índice recusa o evento e não há encerramento para devolver. É invariante quebrada, só por SQL direto: 500 genérico, com log de
	 * erro, e nada novo é gravado. (Pelas rotas, com a trava, dois encerramentos não acontecem: ver as corridas deste arquivo.)
	 */
	@Test
	void deve_dar_500_generico_quando_o_indice_recusa_o_evento_e_a_tentativa_continua_em_andamento() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		vencer(id);
		jdbc.update("INSERT INTO tentativa_evento (tentativa_id, tipo, ocorrido_em, criado_em, atualizado_em) "
				+ "VALUES (?, 'EXPIRADA', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", idInternoDaTentativa(id));

		Response lida = ler(aluno, id);

		assertThat(lida.statusCode()).as(lida.asString()).isEqualTo(500);
		assertThat((String) lida.path("codigo")).isEqualTo("ERRO_INTERNO");
		assertThat(lida.asString()).as("nada interno na resposta").doesNotContain("uk_tentativa", "Exception");
		assertThat(statusDaTentativa(id)).as("nada foi encerrado").isEqualTo("EM_ANDAMENTO");
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

}
