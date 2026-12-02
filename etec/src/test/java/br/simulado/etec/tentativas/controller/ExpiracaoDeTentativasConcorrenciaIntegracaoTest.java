package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;

import org.junit.jupiter.api.Test;

import br.simulado.etec.tentativas.service.ExpiracaoDeTentativas;
import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * O job contra os pedidos ao vivo e contra outro job, no MySQL real (D213; plano, seção E). O que tem de valer em qualquer ordem:
 * sem 500 nem 503, cada tentativa vencida com UM só evento de encerramento ("expirada"), e a nota igual às respostas que ficaram.
 */
class ExpiracaoDeTentativasConcorrenciaIntegracaoTest extends AbstractExpiracaoIntegrationTest {

	/** Uma tentativa vencida, com uma resposta certa salva ANTES de vencer. */
	private String vencidaComUmaResposta(Usuario aluno, String prova) {
		String id = iniciarId(aluno, prova);
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		vencer(id);
		return id;
	}

	/**
	 * Rodadas com a MESMA tentativa vencida sendo tocada ao mesmo tempo por dois jobs, GET, finalizar, resultado e PUT: todos os
	 * pedidos de leitura e o finalizar dão 200, o PUT dá 409 EXPIRADA, e quem expirou foi um só.
	 */
	@Test
	void deve_expirar_uma_vez_so_em_rodadas_de_dois_jobs_e_pedidos_ao_vivo_sobre_as_mesmas_vencidas() throws Exception {
		String prova = provaPublicadaCom(3);

		for (int rodada = 0; rodada < 6; rodada++) {
			List<Usuario> alunos = new ArrayList<>();
			List<String> ids = new ArrayList<>();
			for (int i = 0; i < 3; i++) {
				Usuario aluno = novoAluno();
				alunos.add(aluno);
				ids.add(vencidaComUmaResposta(aluno, prova));
			}
			List<Callable<Object>> pedidos = new ArrayList<>();
			pedidos.add(() -> job.expirarVencidas());
			pedidos.add(() -> job.expirarVencidas());
			for (int i = 0; i < 3; i++) {
				Usuario aluno = alunos.get(i);
				String id = ids.get(i);
				String questao = questaoDa(id, 2);
				pedidos.add(() -> ler(aluno, id));
				pedidos.add(() -> finalizar(aluno, id));
				pedidos.add(() -> resultado(aluno, id));
				pedidos.add(() -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}"));
			}

			List<Object> saidas = executarSimultaneamente(pedidos);

			List<Integer> status = new ArrayList<>();
			for (int i = 2; i < saidas.size(); i++) {
				Response resposta = (Response) saidas.get(i);
				status.add(resposta.statusCode());
				assertThat(resposta.statusCode()).as("pedido %d: %s", i, resposta.asString()).isIn(200, 409);
				if (resposta.statusCode() == 409) {
					assertThat(resposta.<String>path("detalhes.motivo")).isEqualTo("EXPIRADA");
				}
			}
			assertThat(status).as("três de cada: ler, finalizar e resultado dão 200; o PUT, 409")
					.containsExactlyInAnyOrder(200, 200, 200, 200, 200, 200, 200, 200, 200, 409, 409, 409);
			job.expirarVencidas(); // o que algum job pulou por estar em uso é pego na execução seguinte
			for (String id : ids) {
				assertThat(statusDaTentativa(id)).isEqualTo("EXPIRADA");
				assertThat(eventosDa(id)).as("um só encerramento, e é o de expiração").containsExactly("INICIADA", "EXPIRADA");
				assertThat(respostasDa(id)).as("o PUT depois de vencida não grava").isEqualTo(1);
				assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(1);
			}
		}
	}

	/** Dois jobs ao mesmo tempo sobre as mesmas vencidas: cada uma é expirada por um só deles (o outro a pula). */
	@Test
	void deve_somar_exatamente_as_vencidas_quando_dois_jobs_rodam_ao_mesmo_tempo() throws Exception {
		String prova = provaPublicadaCom(2);

		for (int rodada = 0; rodada < 6; rodada++) {
			List<String> ids = new ArrayList<>();
			for (int i = 0; i < 6; i++) {
				ids.add(vencidaComUmaResposta(novoAluno(), prova));
			}

			List<ExpiracaoDeTentativas.Resumo> resumos = executarSimultaneamente(
					List.<Callable<ExpiracaoDeTentativas.Resumo>>of(() -> job.expirarVencidas(), () -> job.expirarVencidas()));

			int expiradas = resumos.stream().mapToInt(ExpiracaoDeTentativas.Resumo::expiradas).sum();
			int falhas = resumos.stream().mapToInt(ExpiracaoDeTentativas.Resumo::falhas).sum();
			assertThat(falhas).as("%s", resumos).isZero();
			assertThat(expiradas).as("a soma das duas execuções: %s", resumos).isEqualTo(6);
			for (String id : ids) {
				assertThat(statusDaTentativa(id)).isEqualTo("EXPIRADA");
				assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
				assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(1);
			}
		}
	}

	/** O PUT que chega dentro da tolerância enquanto o job roda é aceito: o job nunca pega o que ainda não venceu. */
	@Test
	void deve_aceitar_o_put_dentro_da_tolerancia_enquanto_o_job_roda() throws Exception {
		String prova = provaPublicadaCom(1);

		for (int rodada = 0; rodada < 6; rodada++) {
			Usuario aluno = novoAluno();
			String id = iniciarId(aluno, prova);
			String questao = questaoDa(id, 1);
			voltarNoTempo(id, 180 * 60 + 1); // passou do prazo há cerca de um segundo; a tolerância é de 3

			List<Object> saidas = executarSimultaneamente(List.<Callable<Object>>of(() -> job.expirarVencidas(),
					() -> responder(aluno, id, questao, "{\"alternativa\":\"A\"}")));

			Response put = (Response) saidas.get(1);
			assertThat(put.statusCode()).as(put.asString()).isEqualTo(200);
			assertThat(statusDaTentativa(id)).isEqualTo("EM_ANDAMENTO");
			assertThat(respostasDa(id)).isEqualTo(1);
		}
	}

}
