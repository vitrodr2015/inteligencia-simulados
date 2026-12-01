package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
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
 * Concorrência do finalizar no MySQL real (D206, D207). Outra conexão segura a linha da tentativa para o pedido parar na fila; a
 * fila é lida ao vivo ({@link FilaDeTravas}). O que tem de valer em qualquer ordem: sem 500, sem nota que não bata com as
 * respostas gravadas, e um só evento de encerramento.
 */
class FinalizarConcorrenciaIntegracaoTest extends AbstractRespostaIntegrationTest {

	/** Dois pedidos na fila da trava da tentativa, na ordem dada; a outra transação só a solta depois de os dois esperarem. */
	private List<Response> naOrdemNaTentativa(String tentativa, Callable<Response> primeiro, Callable<Response> segundo)
			throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, tentativa);
			Future<Response> a = pool.submit(primeiro);
			FilaDeTravas.esperar(MYSQL, 1);
			Future<Response> b = pool.submit(segundo);
			FilaDeTravas.esperar(MYSQL, 2);
			outra.rollback();
			return List.of(a.get(60, TimeUnit.SECONDS), b.get(60, TimeUnit.SECONDS));
		}
		finally {
			pool.shutdownNow();
		}
	}

	/**
	 * Determinístico: enquanto o finalizar espera a trava, outra transação encerra a tentativa. Com a trava, o finalizar acorda,
	 * enxerga o estado gravado e o devolve, sem recalcular nem gravar um segundo evento.
	 */
	@Test
	void deve_devolver_o_encerramento_que_outra_transacao_fez_enquanto_o_finalizar_esperava_a_trava() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		long interno = idInternoDaTentativa(id);

		Response resposta = comATentativaTravada(id, () -> finalizar(aluno, id), outra -> {
			executar(outra, "UPDATE tentativa SET status = 'FINALIZADA', finalizada_em = TIMESTAMPADD(SECOND, 5, iniciada_em), "
					+ "nota = 0 WHERE id = " + interno);
			executar(outra, "INSERT INTO tentativa_evento (tentativa_id, tipo, ocorrido_em, criado_em, atualizado_em) VALUES ("
					+ interno + ", 'FINALIZADA', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))");
		});

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		resposta.then().body("status", equalTo("FINALIZADA")).body("nota", equalTo(0));
		assertThat(Instant.parse(resposta.path("finalizadaEm"))).as("o fim que a outra gravou, e não o deste pedido")
				.isEqualTo(instanteDa("finalizada_em", id));
		assertThat(eventosDa(id)).as("um só evento de encerramento").containsExactly("INICIADA", "FINALIZADA");
	}

	/**
	 * A limitação aceita da Q12 (seção 11 do contrato), no finalizar: quem expirou a tentativa antes, lendo um relógio posterior,
	 * decide. O finalizar que esperava atrás dele devolve 200 com EXPIRADA, o fim gravado e um só evento, sem recalcular.
	 */
	@Test
	void deve_devolver_expirada_ao_finalizar_que_esperava_atras_de_quem_expirou_a_tentativa() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		long interno = idInternoDaTentativa(id);

		Response resposta = comATentativaTravada(id, () -> finalizar(aluno, id), outra -> {
			executar(outra, "UPDATE tentativa SET status = 'EXPIRADA', finalizada_em = prazo_em, nota = 0 WHERE id = " + interno);
			executar(outra, "INSERT INTO tentativa_evento (tentativa_id, tipo, ocorrido_em, criado_em, atualizado_em) VALUES ("
					+ interno + ", 'EXPIRADA', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))");
		});

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		assertThat(resposta.<String>path("status")).isEqualTo("EXPIRADA");
		assertThat(Instant.parse(resposta.path("finalizadaEm"))).isEqualTo(instanteDa("prazo_em", id));
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	/** A resposta que outra transação confirmou enquanto o finalizar esperava entra na nota: ele lê DEPOIS de pegar a trava. */
	@Test
	void deve_contar_a_resposta_que_outra_transacao_gravou_enquanto_o_finalizar_esperava_a_trava() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		long interno = idInternoDaTentativa(id);

		Response resposta = comATentativaTravada(id, () -> finalizar(aluno, id),
				outra -> executar(outra, "INSERT INTO resposta (tentativa_questao_id, alternativa, acertou, tempo_gasto_ms, "
						+ "respondida_em, criado_em, atualizado_em) SELECT id, 'A', TRUE, 5, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), "
						+ "UTC_TIMESTAMP(3) FROM tentativa_questao WHERE tentativa_id = " + interno + " AND ordem = 1"));

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		resposta.then().body("nota", equalTo(1)).body("acertos", equalTo(1)).body("emBranco", equalTo(1))
				.body("status", equalTo("FINALIZADA"));
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(1);
	}

	/** Na fila: o finalizar primeiro, o PUT depois. O PUT acorda com a tentativa encerrada: 409 FINALIZADA, e nada é gravado. */
	@Test
	void deve_recusar_o_put_que_pegou_a_trava_depois_do_finalizar() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);

		List<Response> respostas = naOrdemNaTentativa(id, () -> finalizar(aluno, id),
				() -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"));

		assertThat(respostas.get(0).statusCode()).as(respostas.get(0).asString()).isEqualTo(200);
		assertThat(respostas.get(0).<Integer>path("nota")).isZero();
		assertThat(respostas.get(1).statusCode()).as(respostas.get(1).asString()).isEqualTo(409);
		assertThat(respostas.get(1).<String>path("detalhes.motivo")).isEqualTo("FINALIZADA");
		assertThat(respostasDa(id)).isZero();
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(0);
	}

	/** Na fila: o PUT primeiro, o finalizar depois. A resposta já estava gravada quando o finalizar contou: entra na nota. */
	@Test
	void deve_contar_o_put_que_pegou_a_trava_antes_do_finalizar() throws Exception {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);

		List<Response> respostas = naOrdemNaTentativa(id, () -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"),
				() -> finalizar(aluno, id));

		assertThat(respostas.get(0).statusCode()).as(respostas.get(0).asString()).isEqualTo(200);
		assertThat(respostas.get(1).statusCode()).as(respostas.get(1).asString()).isEqualTo(200);
		assertThat(respostas.get(1).<Integer>path("nota")).isEqualTo(1);
		assertThat(respostasDa(id)).isEqualTo(1);
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(acertosGravadosDa(id));
	}

	/**
	 * Q12 no finalizar: o pedido chega com a tentativa dentro da tolerância e para na fila. O prazo é movido para o limite cair
	 * DEPOIS da chegada e ANTES de a trava ser solta. Quem lesse o relógio depois da trava veria a tentativa vencida e a
	 * expiraria; pelo instante de chegada, é FINALIZADA, com o fim da chegada.
	 */
	@Test
	void deve_finalizar_o_pedido_que_chegou_no_prazo_e_so_conseguiu_a_trava_depois_da_tolerancia() throws Exception {
		Usuario aluno = novoAluno();
		Response criada = iniciar(aluno, provaPublicadaCom(1));
		criada.then().statusCode(201);
		String id = criada.path("id");
		Instant prazoAtual = Instant.parse(criada.path("prazoEm"));

		Response resposta = comATentativaTravada(id, () -> finalizar(aluno, id), outra -> {
			Thread.sleep(5);
			Instant limite = Instant.now().truncatedTo(ChronoUnit.MILLIS); // depois da chegada
			long recuo = Duration.between(prazoAtual, limite.minusSeconds(3)).toNanos() / 1000;
			executar(outra, "UPDATE tentativa SET iniciada_em = TIMESTAMPADD(MICROSECOND, " + recuo + ", iniciada_em), "
					+ "prazo_em = TIMESTAMPADD(MICROSECOND, " + recuo + ", prazo_em) WHERE id = " + idInternoDaTentativa(id));
			Thread.sleep(25); // a trava só é solta com o relógio já além do limite
		});

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		assertThat(resposta.<String>path("status")).as("a chegada foi dentro da tolerância").isEqualTo("FINALIZADA");
		assertThat(Instant.parse(resposta.path("finalizadaEm"))).as("o fim é a chegada, antes do limite")
				.isBefore(instanteDa("prazo_em", id).plusSeconds(3));
		assertThat(eventosDa(id)).containsExactly("INICIADA", "FINALIZADA");
	}

	/**
	 * Rodadas de PUTs e de dois finalizar ao mesmo tempo: cada PUT é 200 (entrou antes) ou 409 FINALIZADA (depois); os dois
	 * finalizar dão 200 com o mesmo corpo; um só evento; e a nota é exatamente o número de respostas certas que ficaram gravadas,
	 * que é o número de PUTs que responderam 200.
	 */
	@Test
	void deve_fechar_a_nota_com_as_respostas_gravadas_em_rodadas_de_puts_e_finalizar_simultaneos() throws Exception {
		String prova = provaPublicadaCom(8);

		for (int rodada = 0; rodada < 8; rodada++) {
			Usuario aluno = novoAluno();
			String id = iniciarId(aluno, prova);
			List<Callable<Response>> pedidos = new ArrayList<>();
			for (int ordem = 1; ordem <= 8; ordem++) {
				String questao = questaoDa(id, ordem);
				pedidos.add(() -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"));
			}
			pedidos.add(() -> finalizar(aluno, id));
			pedidos.add(() -> finalizar(aluno, id));

			List<Response> respostas = executarSimultaneamente(pedidos);

			List<Integer> statusDosPuts = respostas.subList(0, 8).stream().map(Response::statusCode).toList();
			assertThat(statusDosPuts).as("PUTs: %s", respostas.subList(0, 8).stream().map(Response::asString).toList())
					.isSubsetOf(200, 409);
			for (Response put : respostas.subList(0, 8)) {
				if (put.statusCode() == 409) {
					assertThat(put.<String>path("detalhes.motivo")).isEqualTo("FINALIZADA");
				}
			}
			Response primeira = respostas.get(8);
			Response segunda = respostas.get(9);
			assertThat(primeira.statusCode()).as(primeira.asString()).isEqualTo(200);
			assertThat(segunda.statusCode()).as(segunda.asString()).isEqualTo(200);
			assertThat(segunda.asString()).as("os dois finalizar devolvem o mesmo").isEqualTo(primeira.asString());
			long salvasComSucesso = statusDosPuts.stream().filter(status -> status == 200).count();
			assertThat(respostasDa(id)).as("as respostas gravadas são as dos PUTs que deram 200").isEqualTo((int) salvasComSucesso);
			assertThat(linhaDaTentativa(id).get("nota")).as("a nota é a das respostas que ficaram").isEqualTo((int) salvasComSucesso)
					.isEqualTo(acertosGravadosDa(id));
			assertThat(primeira.<Integer>path("nota")).isEqualTo((int) salvasComSucesso);
			assertThat(eventosDa(id)).containsExactly("INICIADA", "FINALIZADA");
		}
	}

	/**
	 * Rodadas com a tentativa JÁ vencida: finalizar, leituras, resultado e PUTs ao mesmo tempo. Todos os pedidos que leem ou
	 * finalizam dão 200, o PUT dá 409 EXPIRADA, um só evento "expirada", e a nota é a das respostas salvas antes.
	 */
	@Test
	void deve_expirar_uma_vez_so_em_rodadas_de_finalizar_leituras_resultado_e_puts_da_vencida() throws Exception {
		String prova = provaPublicadaCom(3);

		for (int rodada = 0; rodada < 5; rodada++) {
			Usuario aluno = novoAluno();
			String id = iniciarId(aluno, prova);
			responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
			String questao = questaoDa(id, 2);
			vencer(id);
			List<Callable<Response>> pedidos = new ArrayList<>();
			for (int i = 0; i < 2; i++) {
				pedidos.add(() -> finalizar(aluno, id));
				pedidos.add(() -> ler(aluno, id));
				pedidos.add(() -> resultado(aluno, id));
				pedidos.add(() -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"));
			}

			List<Response> respostas = executarSimultaneamente(pedidos);

			assertThat(respostas.stream().map(Response::statusCode).sorted())
					.as("status: %s", respostas.stream().map(Response::asString).toList())
					.containsExactly(200, 200, 200, 200, 200, 200, 409, 409);
			assertThat(respostas.get(0).<String>path("status")).isEqualTo("EXPIRADA");
			assertThat(respostas.get(4).asString()).as("os dois finalizar").isEqualTo(respostas.get(0).asString());
			assertThat(respostas.get(7).<String>path("detalhes.motivo")).isEqualTo("EXPIRADA");
			assertThat(eventosDa(id)).as("um só evento de encerramento").containsExactly("INICIADA", "EXPIRADA");
			assertThat(respostasDa(id)).isEqualTo(1);
			assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(1);
			assertThat(respostas.get(2).<Integer>path("nota")).isEqualTo(1);
		}
	}

}
