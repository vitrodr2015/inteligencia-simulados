package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;

import br.simulado.etec.integracao.FilaDeTravas;
import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * Concorrência das respostas no MySQL real (D202, D203). Outra conexão segura a linha da tentativa para o pedido parar na fila; a
 * fila é lida ao vivo ({@link FilaDeTravas}).
 */
class RespostaConcorrenciaIntegracaoTest extends AbstractRespostaIntegrationTest {

	private void travarTentativa(Connection conexao, String tentativa) throws SQLException {
		executar(conexao, "SELECT id FROM tentativa WHERE id = " + idInternoDaTentativa(tentativa) + " FOR UPDATE");
	}

	/** O que a outra transação faz enquanto o pedido espera a trava da tentativa. */
	private interface Mudanca {
		void em(Connection outra) throws SQLException, InterruptedException;
	}

	private Response comATentativaTravada(String tentativa, Callable<Response> pedido, Mudanca mudanca) throws Exception {
		ExecutorService pool = Executors.newSingleThreadExecutor();
		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, tentativa);
			Future<Response> resposta = pool.submit(pedido);
			FilaDeTravas.esperar(MYSQL, 1);
			mudanca.em(outra);
			outra.commit();
			return resposta.get(60, TimeUnit.SECONDS);
		}
		finally {
			pool.shutdownNow();
		}
	}

	/**
	 * Determinístico: enquanto o PUT espera a trava, outra transação grava a resposta da MESMA questão. Com a trava, o PUT acorda,
	 * enxerga a linha e a altera. Sem ela, não teria visto a linha, tentaria inserir outra e bateria no índice único (500).
	 */
	@Test
	void deve_alterar_a_resposta_que_outra_transacao_gravou_enquanto_esperava_a_trava() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);

		Response resposta = comATentativaTravada(id, () -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"),
				outra -> executar(outra, "INSERT INTO resposta (tentativa_questao_id, alternativa, acertou, tempo_gasto_ms, "
						+ "respondida_em, criado_em, atualizado_em) SELECT id, 'B', FALSE, 7, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), "
						+ "UTC_TIMESTAMP(3) FROM tentativa_questao WHERE tentativa_id = " + idInternoDaTentativa(id)));

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		assertThat((Integer) resposta.path("tempoGastoMs")).as("o tempo omitido manteve o da outra").isEqualTo(7);
		assertThat(respostasDa(id)).isEqualTo(1);
		assertThat(linhaDaResposta(id, 1).get("alternativa")).isEqualTo("A");
		assertThat(linhaDaResposta(id, 1).get("acertou")).isEqualTo(true);
	}

	/** Respostas DIFERENTES da mesma questão ao mesmo tempo: sem 500, uma linha só, e ela é inteira de um dos pedidos. */
	@Test
	void deve_ficar_com_uma_linha_inteira_de_um_dos_pedidos_em_rodadas_de_respostas_diferentes_simultaneas() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(8));
		List<String> letras = List.of("A", "B", "C", "D", "E");

		for (int ordem = 1; ordem <= 8; ordem++) {
			String questao = questaoDa(id, ordem);
			List<Callable<Response>> pedidos = new ArrayList<>();
			for (int i = 0; i < letras.size(); i++) {
				String corpo = "{\"alternativa\":\"" + letras.get(i) + "\",\"tempoGastoMs\":" + (i + 1) * 1000 + "}";
				pedidos.add(() -> responder(aluno, id, questao, corpo));
			}

			List<Response> respostas = executarSimultaneamente(pedidos);

			assertThat(respostas.stream().map(Response::statusCode))
					.as("status: %s", respostas.stream().map(Response::asString).toList()).containsOnly(200);
			Map<String, Object> linha = linhaDaResposta(id, ordem);
			int vencedor = letras.indexOf((String) linha.get("alternativa"));
			assertThat(linha.get("tempo_gasto_ms")).as("o tempo é o do mesmo pedido").isEqualTo((vencedor + 1) * 1000L);
			assertThat(linha.get("acertou")).isEqualTo(vencedor == 0);
		}
		assertThat(respostasDa(id)).isEqualTo(8);
	}

	/** Com a ordem na fila fixada, vale a de quem pegou a trava por último. */
	@Test
	void deve_valer_a_resposta_que_pegou_a_trava_por_ultimo() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, id);
			Future<Response> primeira = pool.submit(() -> responder(aluno, id, questao, "{\"alternativa\":\"C\"}"));
			FilaDeTravas.esperar(MYSQL, 1);
			Future<Response> segunda = pool.submit(() -> responder(aluno, id, questao, "{\"alternativa\":\"D\"}"));
			FilaDeTravas.esperar(MYSQL, 2);
			outra.rollback();
			assertThat(primeira.get(60, TimeUnit.SECONDS).statusCode()).isEqualTo(200);
			assertThat(segunda.get(60, TimeUnit.SECONDS).statusCode()).isEqualTo(200);
		}
		finally {
			pool.shutdownNow();
		}

		assertThat(linhaDaResposta(id, 1).get("alternativa")).isEqualTo("D");
		assertThat(respostasDa(id)).isEqualTo(1);
	}

	/**
	 * Q12: vale o instante de CHEGADA. O pedido chega com a tentativa no prazo e para na fila. Só então o prazo é movido para que o
	 * limite (prazo mais 3 s) caia num instante que está DEPOIS da chegada e ANTES de a trava ser solta. Quem lesse o relógio depois
	 * da trava veria a tentativa vencida.
	 */
	@Test
	void deve_aceitar_a_resposta_que_chegou_no_prazo_e_so_conseguiu_a_trava_depois_da_tolerancia() throws Exception {
		Usuario aluno = novoAluno();
		Response criada = iniciar(aluno, provaPublicadaCom(1));
		criada.then().statusCode(201);
		String id = criada.path("id");
		String questao = questaoDa(id, 1);
		Instant prazoAtual = Instant.parse(criada.path("prazoEm"));

		Response resposta = comATentativaTravada(id, () -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"), outra -> {
			Thread.sleep(5);
			Instant limite = Instant.now().truncatedTo(ChronoUnit.MILLIS); // depois da chegada
			long recuo = Duration.between(prazoAtual, limite.minusSeconds(3)).toNanos() / 1000;
			executar(outra, "UPDATE tentativa SET iniciada_em = TIMESTAMPADD(MICROSECOND, " + recuo + ", iniciada_em), "
					+ "prazo_em = TIMESTAMPADD(MICROSECOND, " + recuo + ", prazo_em) WHERE id = " + idInternoDaTentativa(id));
			Thread.sleep(25); // a trava só é solta com o relógio já além do limite
		});

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		assertThat(respostasDa(id)).isEqualTo(1);
		assertThat(statusDaTentativa(id)).isEqualTo("EM_ANDAMENTO");
		// e o pedido que chega agora, depois do limite, é recusado: o prazo movido é mesmo o que vale
		assertThat(responder(aluno, id, questao, "{\"alternativa\":\"B\"}").statusCode()).isEqualTo(409);
	}

	/** Quem encerrou enquanto o PUT esperava decide: 409 com o motivo do que está gravado, sem gravar a resposta. */
	@Test
	void deve_respeitar_o_encerramento_que_outra_transacao_fez_enquanto_o_put_esperava_a_trava() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);

		Response resposta = comATentativaTravada(id, () -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"),
				outra -> executar(outra, "UPDATE tentativa SET status = 'FINALIZADA', finalizada_em = iniciada_em, nota = 0 "
						+ "WHERE id = " + idInternoDaTentativa(id)));

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(409);
		assertThat((String) resposta.path("detalhes.motivo")).isEqualTo("FINALIZADA");
		assertThat(respostasDa(id)).isZero();
		assertThat(statusDaTentativa(id)).isEqualTo("FINALIZADA");
	}

	@Test
	void deve_expirar_uma_vez_so_em_rodadas_de_respostas_e_leituras_simultaneas_da_vencida() throws Exception {
		String prova = provaPublicadaCom(3);

		for (int rodada = 0; rodada < 5; rodada++) {
			Usuario aluno = novoAluno();
			String id = iniciarId(aluno, prova);
			responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
			String questao = questaoDa(id, 2);
			vencer(id);
			List<Callable<Response>> pedidos = new ArrayList<>();
			for (int i = 0; i < 4; i++) {
				pedidos.add(() -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"));
				pedidos.add(() -> ler(aluno, id));
			}

			List<Response> respostas = executarSimultaneamente(pedidos);

			assertThat(respostas.stream().map(Response::statusCode).sorted())
					.as("status: %s", respostas.stream().map(Response::asString).toList())
					.containsExactly(200, 200, 200, 200, 409, 409, 409, 409);
			assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
			assertThat(respostasDa(id)).isEqualTo(1);
			assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(1);
		}
	}

	/** A defesa do índice do evento também no PUT: com um "expirada" já gravado (só por SQL), é 409, e não 500. */
	@Test
	void deve_dar_409_e_nao_500_quando_o_indice_recusa_um_segundo_evento_de_expiracao_no_put() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		vencer(id);
		jdbc.update("INSERT INTO tentativa_evento (tentativa_id, tipo, ocorrido_em, criado_em, atualizado_em) "
				+ "VALUES (?, 'EXPIRADA', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", idInternoDaTentativa(id));

		Response resposta = responder(aluno, id, questao, "{\"alternativa\":\"A\"}");

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(409);
		assertThat((String) resposta.path("detalhes.motivo")).isEqualTo("EXPIRADA");
		assertThat(respostasDa(id)).isZero();
	}

}
