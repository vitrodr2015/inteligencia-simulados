package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * GET /tentativas/{id}/resultado contra MySQL real (D89, D209, D210). O resultado é a única saída do aluno com gabarito, e só
 * depois de a tentativa estar encerrada; tudo vem do snapshot.
 */
class ResultadoIntegracaoTest extends AbstractRespostaIntegrationTest {

	private static final List<String> CHAVES = List.of("nota", "total", "acertos", "erros", "emBranco", "itens");

	private static final List<String> CHAVES_DO_ITEM = List.of("ordem", "questaoId", "alternativaMarcada", "gabarito", "correta",
			"explicacao");

	/** Quatro questões: a 1 certa, a 2 errada, a 3 em branco (salva), a 4 nunca respondida. A explicação é só da 1. */
	private String tentativaComRespostas(Usuario aluno, String subtopico) {
		String id = iniciarId(aluno, provaPublicadaCom(subtopico, 4));
		definirExplicacao(id, 1, "Porque A é a certa.");
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(aluno, id, questaoDa(id, 2), "{\"alternativa\":\"B\"}").then().statusCode(200);
		responder(aluno, id, questaoDa(id, 3), "{\"alternativa\":null}").then().statusCode(200);
		return id;
	}

	@Test
	void deve_dar_409_em_andamento_sem_vazar_nada_e_sem_escrever_nada() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno, criarSubtopico());
		Map<String, Object> antes = linhaDaTentativa(id);

		Response resposta = resultado(aluno, id);

		verificarErro(resposta, 409, "Conflict", "TENTATIVA_EM_ANDAMENTO");
		assertThat(new ArrayList<>(resposta.jsonPath().getMap("$").keySet())).as("só o envelope do erro, sem detalhes")
				.containsExactly("dataHora", "status", "erro", "codigo", "mensagem");
		assertThat(resposta.asString()).doesNotContain("gabarito", "explicacao", "itens", "correta", "acertos", "nota",
				"Porque A");
		assertThat(linhaDaTentativa(id)).isEqualTo(antes);
		assertThat(eventosDa(id)).containsExactly("INICIADA");
	}

	@Test
	void deve_continuar_dando_409_dentro_da_tolerancia_sem_expirar_a_tentativa() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno, criarSubtopico());
		voltarNoTempo(id, 180 * 60 + 1); // passou do prazo há cerca de um segundo; a tolerância é de 3
		Map<String, Object> antes = linhaDaTentativa(id);

		Response resposta = resultado(aluno, id);

		verificarErro(resposta, 409, "Conflict", "TENTATIVA_EM_ANDAMENTO");
		assertThat(resposta.asString()).doesNotContain("gabarito", "itens");
		assertThat(linhaDaTentativa(id)).as("nada foi gravado").isEqualTo(antes);
		assertThat(statusDaTentativa(id)).isEqualTo("EM_ANDAMENTO");
	}

	@Test
	void deve_dar_200_com_a_revisao_por_questao_depois_de_finalizar_com_as_somas_e_sem_cache() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno, criarSubtopico());
		Response finalizada = finalizar(aluno, id);
		finalizada.then().statusCode(200);
		List<String> questoes = ler(aluno, id).path("questoes.questaoId");

		Response resposta = resultado(aluno, id);

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		assertThat(resposta.getHeader("Cache-Control")).as("traz gabarito: nada de cache").contains("no-store");
		assertThat(new ArrayList<>(resposta.jsonPath().getMap("$").keySet())).containsExactlyElementsOf(CHAVES);
		resposta.then().body("nota", equalTo(1)).body("total", equalTo(4)).body("acertos", equalTo(1))
				.body("erros", equalTo(1)).body("emBranco", equalTo(2)).body("itens.size()", equalTo(4));
		assertThat(resposta.<Integer>path("acertos") + resposta.<Integer>path("erros") + resposta.<Integer>path("emBranco"))
				.as("acertos + erros + emBranco = total").isEqualTo(resposta.<Integer>path("total"));
		for (int i = 0; i < 4; i++) {
			assertThat(new ArrayList<>(resposta.jsonPath().getMap("itens[" + i + "]").keySet()))
					.containsExactlyElementsOf(CHAVES_DO_ITEM);
			resposta.then().body("itens[" + i + "].ordem", equalTo(i + 1)).body("itens[" + i + "].questaoId", equalTo(questoes.get(i)))
					.body("itens[" + i + "].gabarito", equalTo("A"));
		}
		resposta.then().body("itens[0].alternativaMarcada", equalTo("A")).body("itens[0].correta", equalTo(true))
				.body("itens[0].explicacao", equalTo("Porque A é a certa."))
				.body("itens[1].alternativaMarcada", equalTo("B")).body("itens[1].correta", equalTo(false))
				.body("itens[1].explicacao", nullValue())
				.body("itens[2].alternativaMarcada", nullValue()).body("itens[2].correta", equalTo(false))
				.body("itens[3].alternativaMarcada", nullValue()).body("itens[3].correta", equalTo(false));
		// a nota é a mesma no finalizar, no resultado e no banco, e é a soma dos acertos gravados
		assertThat(resposta.<Integer>path("nota")).isEqualTo(finalizada.<Integer>path("nota"))
				.isEqualTo(linhaDaTentativa(id).get("nota")).isEqualTo(acertosGravadosDa(id));
	}

	@Test
	void deve_dar_o_mesmo_resultado_em_chamadas_repetidas_sem_gravar_nada() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno, criarSubtopico());
		finalizar(aluno, id).then().statusCode(200);
		Response primeira = resultado(aluno, id);
		Map<String, Object> antes = linhaDaTentativa(id);

		Response segunda = resultado(aluno, id);

		assertThat(segunda.asString()).isEqualTo(primeira.asString());
		assertThat(linhaDaTentativa(id)).isEqualTo(antes);
		assertThat(eventosDa(id)).containsExactly("INICIADA", "FINALIZADA");
	}

	@Test
	void deve_expirar_a_vencida_e_gravar_antes_de_responder_o_resultado() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno, criarSubtopico());
		vencer(id);

		Response resposta = resultado(aluno, id);

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		resposta.then().body("nota", equalTo(1)).body("emBranco", equalTo(2));
		assertThat(statusDaTentativa(id)).as("a expiração foi gravada").isEqualTo("EXPIRADA");
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(1);
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	/**
	 * Q15 no resultado: o gabarito e a explicação são os da versão do SNAPSHOT. Depois de a tentativa encerrar, o gabarito é
	 * corrigido e publicado; o resultado não muda, nem a nota.
	 */
	@Test
	void deve_dar_o_mesmo_resultado_mesmo_depois_de_o_gabarito_ser_corrigido_e_publicado() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String id = tentativaComRespostas(aluno, subtopico);
		finalizar(aluno, id).then().statusCode(200);
		Response antes = resultado(aluno, id);
		antes.then().statusCode(200).body("itens[0].gabarito", equalTo("A")).body("itens[0].correta", equalTo(true));

		// Só a questão 1 é corrigida (a certa passaria a ser errada). Corrigir as duas trocaria qual delas acerta e a contagem
		// ficaria igual por coincidência: recalcular com o gabarito de hoje não seria percebido.
		String corrigida = questaoDa(id, 1);
		novaVersao(corrigida).then().statusCode(201);
		editarQuestao(corrigida, corpoDoPut(subtopico, "Gabarito corrigido", "\"gabarito\":\"B\"")).then().statusCode(200);
		publicarQuestao(corrigida).then().statusCode(200);

		Response depois = resultado(aluno, id);

		assertThat(depois.asString()).as("nada do resultado depende do gabarito de hoje").isEqualTo(antes.asString());
		depois.then().body("nota", equalTo(1)).body("itens[1].gabarito", equalTo("A")).body("itens[1].correta", equalTo(false))
				.body("itens[0].explicacao", equalTo("Porque A é a certa."));
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(1);
	}

	@Test
	void deve_dar_404_a_outro_aluno_e_a_inexistente_sem_vazar_nada_e_400_ao_id_malformado() {
		Usuario dono = novoAluno();
		Usuario outro = novoAluno();
		String id = tentativaComRespostas(dono, criarSubtopico());
		finalizar(dono, id).then().statusCode(200);

		Response alheia = resultado(outro, id);
		Response inexistente = resultado(dono, UUID.randomUUID().toString());
		Response malformado = resultado(dono, "abc");

		verificarErro(alheia, 404, "Not Found", "TENTATIVA_NAO_ENCONTRADA");
		verificarErro(inexistente, 404, "Not Found", "TENTATIVA_NAO_ENCONTRADA");
		assertThat(alheia.asString()).doesNotContain("gabarito", "itens", "nota");
		assertThat(malformado.statusCode()).isEqualTo(400);
	}

	/** Depois de encerrada, nenhuma outra rota do aluno passa a trazer gabarito, explicação ou acerto: só o /resultado. */
	@Test
	void deve_manter_o_gabarito_fora_das_outras_rotas_depois_de_encerrada() {
		Usuario aluno = novoAluno();
		String id = tentativaComRespostas(aluno, criarSubtopico());
		Response finalizada = finalizar(aluno, id);
		Response lida = ler(aluno, id);
		Response recusada = responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}");

		for (Response r : List.of(finalizada, lida, recusada)) {
			assertThat(r.asString()).doesNotContain("gabarito", "explicacao", "correta", "acertou", "itens", "Porque A");
		}
		lida.then().statusCode(200).body("status", equalTo("FINALIZADA")).body("nota", equalTo(1));
		resultado(aluno, id).then().statusCode(200).body(containsString("gabarito"));
	}

}
