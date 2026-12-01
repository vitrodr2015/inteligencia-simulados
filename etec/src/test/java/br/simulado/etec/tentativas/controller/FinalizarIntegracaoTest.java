package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * POST /tentativas/{id}/finalizar contra MySQL real (D206, D207, D208). O que importa aqui: a finalização grava finalizadaEm, nota e
 * UM evento; a vencida vira EXPIRADA com a expiração gravada e responde 200; repetir não grava nada; e a saída não traz gabarito.
 */
class FinalizarIntegracaoTest extends AbstractRespostaIntegrationTest {

	private static final List<String> CHAVES = List.of("id", "status", "finalizadaEm", "nota", "total", "acertos", "erros",
			"emBranco");

	/** Quatro questões: a 1 certa, a 2 errada, a 3 em branco (salva), a 4 nunca respondida. */
	private String tentativaComRespostas(Usuario aluno) {
		String id = iniciarId(aluno, provaPublicadaCom(4));
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(aluno, id, questaoDa(id, 2), "{\"alternativa\":\"B\"}").then().statusCode(200);
		responder(aluno, id, questaoDa(id, 3), "{\"alternativa\":null}").then().statusCode(200);
		return id;
	}

	@Test
	void deve_finalizar_com_200_gravar_a_nota_o_fim_e_um_so_evento_e_nao_trazer_gabarito() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno);
		Instant antes = Instant.now();

		Response resposta = finalizar(aluno, id);

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		assertThat(resposta.jsonPath().getMap("$").keySet()).as("só estes campos, nesta ordem").containsExactlyElementsOf(CHAVES);
		resposta.then().body("id", equalTo(id)).body("status", equalTo("FINALIZADA")).body("nota", equalTo(1))
				.body("total", equalTo(4)).body("acertos", equalTo(1)).body("erros", equalTo(1)).body("emBranco", equalTo(2));
		Instant fim = Instant.parse(resposta.path("finalizadaEm"));
		assertThat(fim).as("o fim é o instante do servidor").isBetween(antes.minusSeconds(1), Instant.now().plusSeconds(1));
		Map<String, Object> linha = linhaDaTentativa(id);
		assertThat(linha.get("status")).isEqualTo("FINALIZADA");
		assertThat(linha.get("nota")).isEqualTo(1);
		assertThat(linha.get("finalizada_em")).isNotNull();
		assertThat(eventosDa(id)).as("um só evento de encerramento").containsExactly("INICIADA", "FINALIZADA");
		assertThat(resposta.asString()).doesNotContain("gabarito", "explicacao", "correta", "itens", "questoes");
	}

	@Test
	void deve_ignorar_status_nota_e_datas_enviados_no_corpo() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));

		Response resposta = requisicaoCom(tokenDeAcesso(aluno)).body("{\"status\":\"EXPIRADA\",\"nota\":99,\"finalizadaEm\":\"2020-01-01T00:00:00.000Z\"}")
				.post(TENTATIVAS + "/" + id + "/finalizar");

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		resposta.then().body("status", equalTo("FINALIZADA")).body("nota", equalTo(0)).body("emBranco", equalTo(2));
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(0);
	}

	@Test
	void deve_finalizar_sem_nenhuma_resposta_com_nota_zero_e_tudo_em_branco() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(3));

		finalizar(aluno, id).then().statusCode(200).body("nota", equalTo(0)).body("total", equalTo(3)).body("acertos", equalTo(0))
				.body("erros", equalTo(0)).body("emBranco", equalTo(3));
		assertThat(respostasDa(id)).isZero();
	}

	@Test
	void deve_devolver_o_mesmo_corpo_sem_gravar_nada_quando_finalizar_de_novo() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno);
		Response primeira = finalizar(aluno, id);
		primeira.then().statusCode(200);
		Map<String, Object> antes = linhaDaTentativa(id);
		List<String> eventosAntes = eventosDa(id);

		Response segunda = finalizar(aluno, id);

		assertThat(segunda.statusCode()).isEqualTo(200);
		assertThat(segunda.asString()).as("o mesmo corpo").isEqualTo(primeira.asString());
		assertThat(linhaDaTentativa(id)).as("nenhuma coluna mudou, nem atualizado_em").isEqualTo(antes);
		assertThat(eventosDa(id)).isEqualTo(eventosAntes).containsExactly("INICIADA", "FINALIZADA");
	}

	@Test
	void deve_finalizar_depois_do_prazo_mas_dentro_da_tolerancia_como_finalizada_com_o_instante_de_chegada() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		voltarNoTempo(id, 180 * 60 + 1); // o prazo passou há cerca de um segundo; a tolerância é de 3

		Response resposta = finalizar(aluno, id);

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		resposta.then().body("status", equalTo("FINALIZADA")).body("nota", equalTo(1));
		assertThat(Instant.parse(resposta.path("finalizadaEm"))).as("é a chegada, depois do prazo")
				.isAfter(instanteDa("prazo_em", id));
		assertThat(eventosDa(id)).containsExactly("INICIADA", "FINALIZADA");
	}

	/**
	 * O RISCO DA FATIA: depois do prazo mais a tolerância, finalizar NÃO vira uma finalização válida. A tentativa é EXPIRADA, com o
	 * fim no prazo e a nota das respostas salvas, a resposta é 200 (D50, D207) e a expiração fica GRAVADA, com um só evento.
	 */
	@Test
	void deve_expirar_e_responder_200_com_a_expiracao_gravada_quando_finalizar_depois_da_tolerancia() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(3));
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(aluno, id, questaoDa(id, 2), "{\"alternativa\":\"C\"}").then().statusCode(200);
		vencer(id);

		Response resposta = finalizar(aluno, id);

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		resposta.then().body("status", equalTo("EXPIRADA")).body("nota", equalTo(1)).body("total", equalTo(3))
				.body("acertos", equalTo(1)).body("erros", equalTo(1)).body("emBranco", equalTo(1));
		Map<String, Object> linha = linhaDaTentativa(id);
		assertThat(linha.get("status")).as("a expiração ficou GRAVADA").isEqualTo("EXPIRADA");
		assertThat(linha.get("finalizada_em")).as("o fim é o prazo (D88)").isEqualTo(linha.get("prazo_em"));
		assertThat(linha.get("nota")).isEqualTo(1);
		assertThat(eventosDa(id)).as("expirada, e não finalizada").containsExactly("INICIADA", "EXPIRADA");
		assertThat(Instant.parse(resposta.path("finalizadaEm"))).isEqualTo(instanteDa("prazo_em", id));

		// o resultado continua consultável, e repetir devolve o mesmo
		resultado(aluno, id).then().statusCode(200).body("nota", equalTo(1));
		assertThat(finalizar(aluno, id).asString()).isEqualTo(resposta.asString());
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	@Test
	void deve_repetir_o_mesmo_corpo_sem_gravar_nada_quando_a_expirada_chama_finalizar_de_novo() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		vencer(id);
		ler(aluno, id).then().statusCode(200).body("status", equalTo("EXPIRADA"));
		Map<String, Object> antes = linhaDaTentativa(id);

		Response resposta = finalizar(aluno, id);

		assertThat(resposta.statusCode()).isEqualTo(200);
		assertThat(resposta.<String>path("status")).isEqualTo("EXPIRADA");
		assertThat(linhaDaTentativa(id)).isEqualTo(antes);
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	@Test
	void deve_recusar_o_put_com_409_finalizada_depois_de_finalizar_sem_gravar_a_resposta() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		finalizar(aluno, id).then().statusCode(200);

		Response resposta = responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}");

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(409);
		assertThat((String) resposta.path("detalhes.motivo")).isEqualTo("FINALIZADA");
		assertThat(respostasDa(id)).isZero();
	}

	@Test
	void deve_dar_404_a_outro_aluno_e_a_inexistente_sem_gravar_nada_e_400_ao_id_malformado() {
		Usuario dono = novoAluno();
		Usuario outro = novoAluno();
		String id = iniciarId(dono, provaPublicadaCom(1));
		Map<String, Object> antes = linhaDaTentativa(id);

		Response alheia = finalizar(outro, id);
		Response inexistente = finalizar(dono, UUID.randomUUID().toString());
		Response malformado = finalizar(dono, "abc");

		verificarErro(alheia, 404, "Not Found", "TENTATIVA_NAO_ENCONTRADA");
		verificarErro(inexistente, 404, "Not Found", "TENTATIVA_NAO_ENCONTRADA");
		assertThat(malformado.statusCode()).isEqualTo(400);
		assertThat(linhaDaTentativa(id)).as("a tentativa do outro não foi tocada").isEqualTo(antes);
		assertThat(eventosDa(id)).containsExactly("INICIADA");
	}

	@Test
	void deve_deixar_o_aluno_iniciar_outra_tentativa_depois_de_finalizar() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(1);
		String id = iniciarId(aluno, prova);
		finalizar(aluno, id).then().statusCode(200);

		iniciar(aluno, prova).then().statusCode(201);

		assertThat(tentativasDe(aluno)).isEqualTo(2);
		assertThat(abertasDe(aluno)).isEqualTo(1);
	}

}
