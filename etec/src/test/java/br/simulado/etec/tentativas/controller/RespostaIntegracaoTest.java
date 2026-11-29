package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import br.simulado.etec.tentativas.repository.RespostaRepository;
import br.simulado.etec.tentativas.repository.TentativaRepository;
import br.simulado.etec.tentativas.service.Pontuacao;
import br.simulado.etec.tentativas.service.RespostaAvaliada;
import br.simulado.etec.tentativas.service.ScoringStrategyDaEtec;
import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/** Salvar a resposta e o tempo, e a nota calculada do que foi salvo (contrato, seção 6; D200 a D205), contra MySQL real. */
class RespostaIntegracaoTest extends AbstractRespostaIntegrationTest {

	/** A duração das provas daqui (180 minutos) em milissegundos: o teto de tempoGastoMs. */
	private static final long TETO = 180L * 60 * 1000;

	@Autowired
	private TentativaRepository repositorioDeTentativas;

	@Autowired
	private RespostaRepository repositorioDeRespostas;

	@Autowired
	private ScoringStrategyDaEtec regraDaEtec;

	@Autowired
	private PlatformTransactionManager transacoes;

	private static Set<String> todasAsChaves(Object no, Set<String> chaves) {
		if (no instanceof Map<?, ?> mapa) {
			mapa.forEach((chave, valor) -> {
				chaves.add((String) chave);
				todasAsChaves(valor, chaves);
			});
		}
		else if (no instanceof List<?> lista) {
			lista.forEach(item -> todasAsChaves(item, chaves));
		}
		return chaves;
	}

	// ----- salvar -----

	@Test
	void deve_salvar_com_200_e_gravar_alternativa_acerto_tempo_horario_e_a_versao_do_snapshot() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		String questao = questaoDa(id, 1);

		Response resposta = responder(aluno, id, questao, "{\"alternativa\":\"A\",\"tempoGastoMs\":1500}");

		resposta.then().statusCode(200).body("questaoId", equalTo(questao)).body("alternativa", equalTo("A"))
				.body("tempoGastoMs", equalTo(1500));
		assertThat(new ArrayList<>(resposta.jsonPath().getMap("$").keySet()))
				.as("só estes campos, nesta ordem: nada de acerto nem gabarito")
				.containsExactly("questaoId", "alternativa", "tempoGastoMs");
		Map<String, Object> linha = linhaDaResposta(id, 1);
		assertThat(linha.get("alternativa")).isEqualTo("A");
		assertThat(linha.get("acertou")).isEqualTo(true);
		assertThat(linha.get("tempo_gasto_ms")).isEqualTo(1500L);
		assertThat(linha.get("respondida_em")).isNotNull();
		assertThat(linha.get("versao")).as("a versão gravada é a do snapshot").isEqualTo(1);
	}

	@Test
	void deve_devolver_no_get_as_respostas_na_ordem_das_questoes_sem_acerto_nem_gabarito() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(3));

		Response certa = responder(aluno, id, questaoDa(id, 3), "{\"alternativa\":\"A\"}");
		Response errada = responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"B\",\"tempoGastoMs\":10}");

		certa.then().statusCode(200).body("tempoGastoMs", nullValue());
		errada.then().statusCode(200);
		assertThat(certa.jsonPath().getMap("$").keySet()).as("certa e errada saem com a mesma forma")
				.isEqualTo(errada.jsonPath().getMap("$").keySet());
		Response lida = ler(aluno, id);
		lida.then().statusCode(200).body("respostas[0].questaoId", equalTo(questaoDa(id, 1)))
				.body("respostas[0].alternativa", equalTo("B")).body("respostas[0].tempoGastoMs", equalTo(10))
				.body("respostas[1].questaoId", equalTo(questaoDa(id, 3))).body("respostas[1].alternativa", equalTo("A"))
				.body("respostas[1].tempoGastoMs", nullValue()).body("nota", nullValue());
		assertThat(lida.<List<Object>>path("respostas")).hasSize(2);
		for (Response r : List.of(certa, errada, lida)) {
			assertThat(todasAsChaves(r.jsonPath().getMap("$"), new LinkedHashSet<>())).doesNotContain("gabarito", "acertou",
					"correta", "acerto", "acertos", "explicacao");
		}
	}

	// ----- idempotência (Q14, Q23) -----

	@ParameterizedTest
	@ValueSource(strings = { "{\"alternativa\":\"A\",\"tempoGastoMs\":900}", "{\"alternativa\":\"A\"}",
			"{\"alternativa\":\"A\",\"tempoGastoMs\":null}" })
	void deve_nao_gravar_nada_quando_o_reenvio_nao_muda_a_resposta(String reenvio) throws InterruptedException {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		responder(aluno, id, questao, "{\"alternativa\":\"A\",\"tempoGastoMs\":900}").then().statusCode(200);
		Map<String, Object> antes = linhaDaResposta(id, 1);
		Map<String, Object> tentativaAntes = linhaDaTentativa(id);
		Thread.sleep(5); // as datas têm milissegundos: sem isto, uma regravação no mesmo milissegundo passaria

		responder(aluno, id, questao, reenvio).then().statusCode(200).body("alternativa", equalTo("A"))
				.body("tempoGastoMs", equalTo(900));

		assertThat(linhaDaResposta(id, 1)).as("nenhuma coluna muda, nem atualizado_em nem respondida_em").isEqualTo(antes);
		assertThat(linhaDaTentativa(id)).isEqualTo(tentativaAntes);
	}

	@Test
	void deve_valer_a_ultima_e_manter_o_tempo_omitido_e_aceitar_tempo_menor() throws InterruptedException {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		responder(aluno, id, questao, "{\"alternativa\":\"B\",\"tempoGastoMs\":5000}").then().statusCode(200);
		assertThat(linhaDaResposta(id, 1).get("acertou")).isEqualTo(false);
		Map<String, Object> primeira = linhaDaResposta(id, 1);
		Thread.sleep(5);

		// outra alternativa, sem tempo: o tempo salvo fica
		responder(aluno, id, questao, "{\"alternativa\":\"A\"}").then().statusCode(200).body("tempoGastoMs", equalTo(5000));
		Map<String, Object> segunda = linhaDaResposta(id, 1);
		assertThat(segunda.get("acertou")).isEqualTo(true);
		assertThat(segunda.get("id")).as("a mesma linha").isEqualTo(primeira.get("id"));
		assertThat(segunda.get("respondida_em")).isNotEqualTo(primeira.get("respondida_em"));

		// a mesma alternativa com tempo MENOR é uma mudança, e é aceita
		responder(aluno, id, questao, "{\"alternativa\":\"A\",\"tempoGastoMs\":100}").then().statusCode(200)
				.body("tempoGastoMs", equalTo(100));
		assertThat(linhaDaResposta(id, 1).get("tempo_gasto_ms")).isEqualTo(100L);

		// null deixa em branco; o tempo null mantém o salvo (Q23)
		responder(aluno, id, questao, "{\"alternativa\":null,\"tempoGastoMs\":null}").then().statusCode(200)
				.body("alternativa", nullValue()).body("tempoGastoMs", equalTo(100));
		Map<String, Object> emBranco = linhaDaResposta(id, 1);
		assertThat(emBranco.get("alternativa")).isNull();
		assertThat(emBranco.get("acertou")).isEqualTo(false);
		assertThat(respostasDa(id)).isEqualTo(1);
	}

	// ----- 400 de forma, antes do 404 (Q10, D200) -----

	@ParameterizedTest(name = "{0}")
	@CsvSource(delimiter = '|', quoteCharacter = '`', value = { "{} | VALIDACAO_FALHOU | alternativa",
			"{\"tempoGastoMs\":10} | VALIDACAO_FALHOU | alternativa", "{\"alternativa\":\"F\"} | VALIDACAO_FALHOU | alternativa",
			"{\"alternativa\":\"a\"} | VALIDACAO_FALHOU | alternativa", "{\"alternativa\":\"\"} | VALIDACAO_FALHOU | alternativa",
			"{\"alternativa\":\"AB\"} | VALIDACAO_FALHOU | alternativa",
			"{\"alternativa\":\"A\",\"tempoGastoMs\":-1} | VALIDACAO_FALHOU | tempoGastoMs",
			"{\"alternativa\":1} | CORPO_ILEGIVEL | -", "{\"alternativa\":true} | CORPO_ILEGIVEL | -",
			"{\"alternativa\":\"A\",\"tempoGastoMs\":\"10\"} | CORPO_ILEGIVEL | -",
			"{\"alternativa\":\"A\",\"tempoGastoMs\":1.5} | CORPO_ILEGIVEL | -",
			"{\"alternativa\":\"A\",\"tempoGastoMs\":true} | CORPO_ILEGIVEL | -", "{\"alternativa\": | CORPO_ILEGIVEL | -" })
	void deve_dar_400_de_forma_antes_do_404_sem_gravar_nada(String corpo, String codigo, String campo) {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));

		Response naPropria = responder(aluno, id, questaoDa(id, 1), corpo);
		Response naInexistente = responder(aluno, UUID.randomUUID().toString(), UUID.randomUUID().toString(), corpo);

		for (Response resposta : List.of(naPropria, naInexistente)) {
			resposta.then().statusCode(400).body("codigo", equalTo(codigo));
			if (!"-".equals(campo)) {
				resposta.then().body("campos.campo", equalTo(List.of(campo)));
			}
		}
		assertThat(respostasDa(id)).isZero();
	}

	// ----- o teto do tempo, depois do 404 e do 409 (Q10) -----

	@Test
	void deve_aceitar_o_tempo_igual_a_duracao_e_recusar_um_milissegundo_acima_sem_gravar() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);

		responder(aluno, id, questao, "{\"alternativa\":\"A\",\"tempoGastoMs\":" + (TETO + 1) + "}").then().statusCode(400)
				.body("codigo", equalTo("VALIDACAO_FALHOU")).body("campos.campo", equalTo(List.of("tempoGastoMs")));
		assertThat(respostasDa(id)).isZero();

		responder(aluno, id, questao, "{\"alternativa\":\"A\",\"tempoGastoMs\":" + TETO + "}").then().statusCode(200);
	}

	@Test
	void deve_dar_o_404_e_o_409_antes_do_400_do_teto() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		String acima = "{\"alternativa\":\"A\",\"tempoGastoMs\":" + (TETO + 1) + "}";

		verificarErro(responder(aluno, UUID.randomUUID().toString(), questao, acima), 404, "Not Found",
				"TENTATIVA_NAO_ENCONTRADA");
		verificarErro(responder(aluno, id, UUID.randomUUID().toString(), acima), 404, "Not Found", "QUESTAO_NAO_ENCONTRADA");
		vencer(id);
		verificarErro(responder(aluno, id, questao, acima), 409, "Conflict", "TENTATIVA_ENCERRADA");
		assertThat(statusDaTentativa(id)).as("o 409 expirou, mesmo com o tempo acima do teto").isEqualTo("EXPIRADA");
		assertThat(respostasDa(id)).isZero();
	}

	// ----- 404 -----

	@Test
	void deve_responder_a_outro_aluno_o_mesmo_404_da_tentativa_inexistente_sem_gravar_nem_expirar() {
		Usuario dono = novoAluno();
		Usuario outro = novoAluno();
		String id = iniciarId(dono, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		vencer(id);

		Response alheia = responder(outro, id, questao, "{\"alternativa\":\"A\"}");
		Response inexistente = responder(outro, UUID.randomUUID().toString(), questao, "{\"alternativa\":\"A\"}");

		verificarErro(alheia, 404, "Not Found", "TENTATIVA_NAO_ENCONTRADA");
		verificarErro(inexistente, 404, "Not Found", "TENTATIVA_NAO_ENCONTRADA");
		assertThat((String) alheia.path("mensagem")).isEqualTo(inexistente.path("mensagem"));
		assertThat(statusDaTentativa(id)).isEqualTo("EM_ANDAMENTO");
		assertThat(respostasDa(id)).isZero();
	}

	@Test
	void deve_dar_404_para_questao_que_nao_e_do_snapshot_sem_gravar_nem_expirar() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String id = iniciarId(aluno, provaPublicadaCom(subtopico, 1));
		String outraTentativa = iniciarId(aluno, provaPublicadaCom(subtopico, 1));
		String deOutraProva = questaoDa(outraTentativa, 1);

		for (String questao : List.of(deOutraProva, UUID.randomUUID().toString())) {
			verificarErro(responder(aluno, id, questao, "{\"alternativa\":\"A\"}"), 404, "Not Found", "QUESTAO_NAO_ENCONTRADA");
		}
		vencer(id);
		verificarErro(responder(aluno, id, deOutraProva, "{\"alternativa\":\"A\"}"), 404, "Not Found",
				"QUESTAO_NAO_ENCONTRADA");

		assertThat(statusDaTentativa(id)).as("o 404 vem antes de qualquer expiração (D201)").isEqualTo("EM_ANDAMENTO");
		assertThat(respostasDa(id)).isZero();
		assertThat(respostasDa(outraTentativa)).isZero();
	}

	@Test
	void deve_dar_400_para_id_malformado_na_rota() {
		Usuario aluno = novoAluno();

		responder(aluno, "abc", UUID.randomUUID().toString(), "{\"alternativa\":\"A\"}").then().statusCode(400)
				.body("codigo", equalTo("PARAMETRO_INVALIDO"));
		responder(aluno, UUID.randomUUID().toString(), "abc", "{\"alternativa\":\"A\"}").then().statusCode(400)
				.body("codigo", equalTo("PARAMETRO_INVALIDO"));
	}

	// ----- prazo, tolerância e 409 -----

	@Test
	void deve_aceitar_a_resposta_um_segundo_depois_do_prazo_dentro_da_tolerancia() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		voltarNoTempo(id, 180 * 60 + 1);

		responder(aluno, id, questao, "{\"alternativa\":\"A\"}").then().statusCode(200);

		assertThat(statusDaTentativa(id)).isEqualTo("EM_ANDAMENTO");
		assertThat(respostasDa(id)).isEqualTo(1);
	}

	/**
	 * O RISCO CRÍTICO: a resposta é 409 e a expiração FICA gravada. Se o 409 saísse de dentro da transação, o rollback desfaria a
	 * expiração. Cinco segundos depois do prazo: fora da tolerância de três.
	 */
	@Test
	void deve_dar_409_e_deixar_a_expiracao_gravada_quando_salva_depois_do_prazo_mais_a_tolerancia() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		Map<String, Object> salvaNoPrazo = linhaDaResposta(id, 1);
		voltarNoTempo(id, 180 * 60 + 5);

		Response atrasada = responder(aluno, id, questaoDa(id, 2), "{\"alternativa\":\"A\"}");

		verificarErro(atrasada, 409, "Conflict", "TENTATIVA_ENCERRADA");
		assertThat((String) atrasada.path("detalhes.motivo")).isEqualTo("EXPIRADA");
		// no banco, lido por fora da aplicação
		Map<String, Object> linha = linhaDaTentativa(id);
		assertThat(linha.get("status")).isEqualTo("EXPIRADA");
		assertThat(linha.get("nota")).as("pontuada com o que foi salvo antes (D6)").isEqualTo(1);
		assertThat(linha.get("finalizada_em")).isEqualTo(linha.get("prazo_em"));
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
		assertThat(respostasDa(id)).as("a atrasada não entrou").isEqualTo(1);
		assertThat(linhaDaResposta(id, 1)).isEqualTo(salvaNoPrazo);

		// repetir, inclusive a resposta que já está salva, continua 409 e não mexe em nada
		verificarErro(responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}"), 409, "Conflict",
				"TENTATIVA_ENCERRADA");
		assertThat(linhaDaTentativa(id)).isEqualTo(linha);
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	@Test
	void deve_dar_409_com_o_motivo_finalizada_quando_a_tentativa_ja_foi_finalizada() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		String questao = questaoDa(id, 1);
		// finalizar ainda não tem rota: o estado vai por SQL
		jdbc.update("UPDATE tentativa SET status = 'FINALIZADA', finalizada_em = iniciada_em, nota = 0 "
				+ "WHERE public_id = UUID_TO_BIN(?)", id);

		Response resposta = responder(aluno, id, questao, "{\"alternativa\":\"A\"}");

		verificarErro(resposta, 409, "Conflict", "TENTATIVA_ENCERRADA");
		assertThat((String) resposta.path("detalhes.motivo")).isEqualTo("FINALIZADA");
		assertThat(statusDaTentativa(id)).isEqualTo("FINALIZADA");
		assertThat(respostasDa(id)).isZero();
	}

	// ----- a nota, do que foi salvo (pendência da fatia 2) -----

	/** Gabaritos diferentes por questão, para um acerto nunca sair de coincidência. */
	private String provaComGabaritos(String subtopico, String... gabaritos) {
		String prova = novaProva(gabaritos.length);
		for (int i = 0; i < gabaritos.length; i++) {
			cadastrar(prova, questaoComGabarito(subtopico, i + 1, gabaritos[i])).then().statusCode(201);
		}
		publicar(prova).then().statusCode(200);
		return prova;
	}

	@Test
	void deve_contar_acertos_erros_e_em_branco_das_respostas_salvas_e_gravar_a_nota_ao_expirar() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaComGabaritos(criarSubtopico(), "B", "C", "D", "E", "A", "B", "C"));
		// acertos: 1, 2 e 5; erros: 3 e 4; em branco: 6 (marcada null) e 7 (nunca respondida)
		String[] marcadas = { "B", "C", "A", "A", "A" };
		for (int ordem = 1; ordem <= marcadas.length; ordem++) {
			responder(aluno, id, questaoDa(id, ordem), "{\"alternativa\":\"" + marcadas[ordem - 1] + "\"}").then()
					.statusCode(200);
		}
		responder(aluno, id, questaoDa(id, 6), "{\"alternativa\":null}").then().statusCode(200);
		vencer(id);

		Response lida = ler(aluno, id);

		lida.then().statusCode(200).body("status", equalTo("EXPIRADA")).body("nota", equalTo(3));
		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(3);
		// acertos, erros e em branco não são gravados nem têm rota até o resultado (fatia 4): a regra da ETEC é aplicada ao que o
		// repositório de verdade lê do banco, como o encerramento faz
		Pontuacao dasSalvas = new TransactionTemplate(transacoes).execute(estado -> {
			var tentativa = repositorioDeTentativas.findById(idInternoDaTentativa(id)).orElseThrow();
			return regraDaEtec.pontuar(repositorioDeRespostas.buscarDaTentativa(tentativa).stream()
					.map(r -> new RespostaAvaliada(r.getAlternativa(), r.isAcertou())).toList(), 7);
		});
		assertThat(dasSalvas).isEqualTo(new Pontuacao(3, 7, 3, 2, 2));
		assertThat(jdbc.queryForList("SELECT r.acertou FROM resposta r JOIN tentativa_questao tq "
				+ "ON tq.id = r.tentativa_questao_id WHERE tq.tentativa_id = ? ORDER BY tq.ordem", Boolean.class,
				idInternoDaTentativa(id))).containsExactly(true, true, false, false, true, false);
	}

	@Test
	void deve_pontuar_o_que_foi_salvo_quando_quem_expira_e_um_novo_inicio() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(3);
		String id = iniciarId(aluno, prova);
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(aluno, id, questaoDa(id, 2), "{\"alternativa\":\"A\"}").then().statusCode(200);
		vencer(id);

		iniciar(aluno, prova).then().statusCode(201).body("respostas.size()", equalTo(0));

		assertThat(linhaDaTentativa(id).get("nota")).isEqualTo(2);
	}

	/**
	 * Q15: o acerto é o da versão do SNAPSHOT. O gabarito é corrigido e publicado no meio: nem o que já estava salvo nem o que é
	 * salvo depois usa o gabarito novo, e a nota não muda. Quem começa depois usa o novo.
	 */
	@Test
	void deve_conferir_pelo_gabarito_do_snapshot_mesmo_depois_de_o_gabarito_ser_corrigido_e_publicado() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String prova = provaPublicadaCom(subtopico, 2);
		String id = iniciarId(aluno, prova);
		String primeira = questaoDa(id, 1);
		String segunda = questaoDa(id, 2);
		responder(aluno, id, primeira, "{\"alternativa\":\"A\"}").then().statusCode(200);

		for (String questao : List.of(primeira, segunda)) {
			novaVersao(questao).then().statusCode(201);
			editarQuestao(questao, corpoDoPut(subtopico, "Gabarito corrigido", "\"gabarito\":\"B\"")).then().statusCode(200);
			publicarQuestao(questao).then().statusCode(200);
		}
		responder(aluno, id, segunda, "{\"alternativa\":\"A\"}").then().statusCode(200);

		assertThat(linhaDaResposta(id, 1).get("acertou")).as("salva antes: não recalcula").isEqualTo(true);
		assertThat(linhaDaResposta(id, 2).get("acertou")).as("salva depois: gabarito do snapshot").isEqualTo(true);
		vencer(id);
		ler(aluno, id).then().statusCode(200).body("nota", equalTo(2));

		Usuario depois = novoAluno();
		String nova = iniciarId(depois, prova);
		responder(depois, nova, primeira, "{\"alternativa\":\"A\"}").then().statusCode(200);
		assertThat(linhaDaResposta(nova, 1).get("acertou")).as("tentativa nova: versão nova").isEqualTo(false);
	}

}
