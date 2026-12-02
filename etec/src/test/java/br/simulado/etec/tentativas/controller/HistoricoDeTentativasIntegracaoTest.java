package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;

import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import br.simulado.etec.tentativas.service.ExpiracaoDeTentativas;
import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import jakarta.persistence.EntityManagerFactory;

/**
 * GET /tentativas (e HEAD) contra MySQL real: o histórico do aluno (D216 a D220; Q17, Q18). O que importa: só as tentativas do
 * próprio aluno, em página, total e contagem; o resumo sem gabarito; os acertos de quem está em andamento escondidos; a ordem estável;
 * a expiração só das vencidas DELE antes de listar; e nenhuma consulta por item.
 */
class HistoricoDeTentativasIntegracaoTest extends AbstractRespostaIntegrationTest {

	private static final List<String> CHAVES = List.of("id", "provaId", "tituloDaProva", "status", "iniciadaEm", "prazoEm",
			"finalizadaEm", "acertos", "nota", "total");

	@Autowired
	private EntityManagerFactory fabrica;

	@Autowired
	private ExpiracaoDeTentativas job;

	private Response listar(Usuario aluno, Object... parametros) {
		RequestSpecification pedido = requisicaoCom(tokenDeAcesso(aluno));
		for (int i = 0; i < parametros.length; i += 2) {
			pedido = pedido.queryParam((String) parametros[i], parametros[i + 1]);
		}
		return pedido.get(TENTATIVAS);
	}

	private static List<String> idsDe(Response resposta) {
		return resposta.path("conteudo.id");
	}

	private String tituloDa(String prova) {
		return jdbc.queryForObject("SELECT titulo FROM prova WHERE public_id = UUID_TO_BIN(?)", String.class, prova);
	}

	/** Uma tentativa em andamento numa prova nova (uma por prova: o D4 só deixa uma aberta por aluno e prova). */
	private String abrir(Usuario aluno, int questoes) {
		return iniciarId(aluno, provaPublicadaCom(questoes));
	}

	// ----- só o próprio aluno -----

	@Test
	void deve_listar_so_as_tentativas_do_proprio_aluno_e_contar_so_elas_nos_totais() {
		Usuario a = novoAluno();
		Usuario b = novoAluno();
		String prova = provaPublicadaCom(1);
		String a1 = iniciarId(a, prova);
		finalizar(a, a1).then().statusCode(200);
		String a2 = iniciarId(a, prova);
		String a3 = abrir(a, 1);
		String b1 = iniciarId(b, prova);
		String b2 = abrir(b, 1);

		Response deA = listar(a, "size", 2);
		Response deB = listar(b);

		deA.then().statusCode(200).body("totalElementos", equalTo(3)).body("totalPaginas", equalTo(2))
				.body("tamanho", equalTo(2)).body("pagina", equalTo(0)).body("conteudo", hasSize(2));
		assertThat(listar(a, "size", 2, "page", 1).<List<String>>path("conteudo.id")).hasSize(1);
		List<String> todasDeA = new ArrayList<>(idsDe(deA));
		todasDeA.addAll(idsDe(listar(a, "size", 2, "page", 1)));
		assertThat(todasDeA).containsExactlyInAnyOrder(a1, a2, a3).doesNotContain(b1, b2);
		deB.then().statusCode(200).body("totalElementos", equalTo(2)).body("totalPaginas", equalTo(1));
		assertThat(idsDe(deB)).containsExactlyInAnyOrder(b1, b2);
	}

	@Test
	void deve_devolver_lista_vazia_a_quem_nao_tem_tentativa_mesmo_havendo_de_outros() {
		Usuario dono = novoAluno();
		Usuario sem = novoAluno();
		abrir(dono, 1);

		listar(sem).then().statusCode(200).body("conteudo", hasSize(0)).body("totalElementos", equalTo(0))
				.body("totalPaginas", equalTo(0)).body("pagina", equalTo(0)).body("tamanho", equalTo(20));
	}

	@Test
	void deve_nao_deixar_o_filtro_por_prova_nem_o_de_status_trazer_tentativa_de_outro_aluno() {
		Usuario a = novoAluno();
		Usuario b = novoAluno();
		String prova = provaPublicadaCom(1);
		String daA = iniciarId(a, prova);
		String daB = iniciarId(b, prova);
		finalizar(b, daB).then().statusCode(200);

		assertThat(idsDe(listar(a, "provaId", prova))).containsExactly(daA);
		assertThat(idsDe(listar(a, "status", "FINALIZADA"))).isEmpty();
		assertThat(idsDe(listar(a, "provaId", prova, "status", "FINALIZADA"))).isEmpty();
		assertThat(idsDe(listar(b, "provaId", prova, "status", "FINALIZADA"))).containsExactly(daB);
	}

	// ----- o resumo (Q17) -----

	@Test
	void deve_dar_o_resumo_de_cada_estado_com_os_campos_na_ordem_do_contrato_e_os_acertos_so_depois_de_encerrar() {
		Usuario aluno = novoAluno();
		String provaX = provaPublicadaCom(4);
		String provaY = provaPublicadaCom(4);
		String finalizada = iniciarId(aluno, provaX);
		responder(aluno, finalizada, questaoDa(finalizada, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(aluno, finalizada, questaoDa(finalizada, 2), "{\"alternativa\":\"B\"}").then().statusCode(200);
		responder(aluno, finalizada, questaoDa(finalizada, 3), "{\"alternativa\":null}").then().statusCode(200);
		finalizar(aluno, finalizada).then().statusCode(200);
		String expirada = iniciarId(aluno, provaX);
		responder(aluno, expirada, questaoDa(expirada, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(aluno, expirada, questaoDa(expirada, 2), "{\"alternativa\":\"A\"}").then().statusCode(200);
		vencer(expirada);
		ler(aluno, expirada).then().statusCode(200);
		String emAndamento = iniciarId(aluno, provaY);
		responder(aluno, emAndamento, questaoDa(emAndamento, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(aluno, emAndamento, questaoDa(emAndamento, 2), "{\"alternativa\":\"A\"}").then().statusCode(200);

		Response resposta = listar(aluno);

		assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
		List<Map<String, Object>> itens = resposta.path("conteudo");
		assertThat(itens).hasSize(3);
		for (int i = 0; i < itens.size(); i++) {
			assertThat(new ArrayList<>(itens.get(i).keySet())).as("campos, na ordem do contrato").containsExactlyElementsOf(CHAVES);
		}
		Map<String, Map<String, Object>> porId = new java.util.HashMap<>();
		itens.forEach(item -> porId.put((String) item.get("id"), item));
		Map<String, Object> f = porId.get(finalizada);
		assertThat(f).containsEntry("status", "FINALIZADA").containsEntry("acertos", 1).containsEntry("nota", 1)
				.containsEntry("total", 4).containsEntry("provaId", provaX).containsEntry("tituloDaProva", tituloDa(provaX));
		assertThat(f.get("finalizadaEm")).isNotNull();
		Map<String, Object> e = porId.get(expirada);
		assertThat(e).containsEntry("status", "EXPIRADA").containsEntry("acertos", 2).containsEntry("nota", 2)
				.containsEntry("total", 4);
		assertThat(e.get("finalizadaEm")).isNotNull();
		Map<String, Object> a = porId.get(emAndamento);
		assertThat(a).containsEntry("status", "EM_ANDAMENTO").containsEntry("total", 4).containsEntry("provaId", provaY)
				.containsEntry("tituloDaProva", tituloDa(provaY));
		assertThat(a.get("finalizadaEm")).as("em andamento: sem fim").isNull();
		assertThat(a.get("nota")).as("em andamento: sem nota").isNull();
		assertThat(a.get("acertos")).as("em andamento: o acerto não sai antes do resultado (D75)").isNull();
		assertThat(a.get("prazoEm")).isNotNull();
		assertThat(a.get("iniciadaEm")).isNotNull();
	}

	@Test
	void deve_nao_trazer_questoes_gabarito_explicacao_nem_acerto_por_questao_no_resumo() {
		Usuario aluno = novoAluno();
		String id = abrir(aluno, 2);
		definirExplicacao(id, 1, "Porque A é a certa.");
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		finalizar(aluno, id).then().statusCode(200);

		Response resposta = listar(aluno);

		assertThat(resposta.asString()).doesNotContain("gabarito", "explicacao", "questoes", "respostas", "correta", "acertou",
				"alternativa", "enunciado", "Porque A", questaoDa(id, 1), "itens");
	}

	@Test
	void deve_conferir_os_acertos_pelo_snapshot_mesmo_depois_de_o_gabarito_ser_corrigido_e_publicado() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String id = iniciarId(aluno, provaPublicadaCom(subtopico, 2));
		String primeira = questaoDa(id, 1);
		responder(aluno, id, primeira, "{\"alternativa\":\"A\"}").then().statusCode(200);
		finalizar(aluno, id).then().statusCode(200);
		Response antes = listar(aluno);
		antes.then().statusCode(200).body("conteudo[0].acertos", equalTo(1)).body("conteudo[0].nota", equalTo(1));

		novaVersao(primeira).then().statusCode(201);
		editarQuestao(primeira, corpoDoPut(subtopico, "Gabarito corrigido", "\"gabarito\":\"B\"")).then().statusCode(200);
		publicarQuestao(primeira).then().statusCode(200);

		assertThat(listar(aluno).asString()).as("nada do histórico depende do gabarito de hoje").isEqualTo(antes.asString());
	}

	@Test
	void deve_dar_o_total_de_questoes_do_snapshot_inclusive_das_nunca_respondidas() {
		Usuario aluno = novoAluno();
		String tres = abrir(aluno, 3);
		String cinco = abrir(aluno, 5);
		responder(aluno, tres, questaoDa(tres, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);

		List<Map<String, Object>> itens = listar(aluno).path("conteudo");

		Map<String, Integer> totais = new java.util.HashMap<>();
		itens.forEach(item -> totais.put((String) item.get("id"), (Integer) item.get("total")));
		assertThat(totais).containsEntry(tres, 3).containsEntry(cinco, 5);
	}

	// ----- ordem e paginação -----

	@Test
	void deve_listar_a_mais_recente_primeiro_por_padrao_e_aceitar_o_sort_por_iniciadaEm_nos_dois_sentidos() {
		Usuario aluno = novoAluno();
		List<String> maisAntigaPrimeiro = new ArrayList<>();
		for (int i = 0; i < 4; i++) {
			String id = abrir(aluno, 1);
			voltarNoTempo(id, (4 - i) * 100L); // a primeira criada é a mais antiga
			maisAntigaPrimeiro.add(id);
		}
		List<String> maisRecentePrimeiro = new ArrayList<>(maisAntigaPrimeiro);
		java.util.Collections.reverse(maisRecentePrimeiro);

		assertThat(idsDe(listar(aluno))).as("padrão").containsExactlyElementsOf(maisRecentePrimeiro);
		assertThat(idsDe(listar(aluno, "sort", "iniciadaEm,desc"))).containsExactlyElementsOf(maisRecentePrimeiro);
		assertThat(idsDe(listar(aluno, "sort", "iniciadaEm,DESC"))).as("a direção aceita qualquer caixa")
				.containsExactlyElementsOf(maisRecentePrimeiro);
		assertThat(idsDe(listar(aluno, "sort", "iniciadaEm,asc"))).containsExactlyElementsOf(maisAntigaPrimeiro);
		assertThat(idsDe(listar(aluno, "sort", "iniciadaEm"))).as("sem direção vale asc (D64)")
				.containsExactlyElementsOf(maisAntigaPrimeiro);
	}

	/** Empates no iniciadaEm: o desempate é o id interno CRESCENTE, também no desc, e a paginação não repete nem perde nada. */
	@Test
	void deve_desempatar_pelo_id_crescente_inclusive_no_desc_e_paginar_sem_repetir_nem_perder() {
		Usuario aluno = novoAluno();
		List<String> criadas = new ArrayList<>();
		for (int i = 0; i < 5; i++) {
			criadas.add(abrir(aluno, 1));
		}
		String instante = "2030-01-01 10:00:00.000"; // longe no futuro: nenhuma vence, e todas empatam
		for (String id : criadas) {
			jdbc.update("UPDATE tentativa SET iniciada_em = ?, prazo_em = TIMESTAMPADD(MINUTE, 180, ?) WHERE public_id = UUID_TO_BIN(?)",
					instante, instante, id);
		}
		List<String> porIdCrescente = criadas.stream().sorted(Comparator.comparingLong(this::idInternoDaTentativa)).toList();

		assertThat(idsDe(listar(aluno))).as("desc, o padrão").containsExactlyElementsOf(porIdCrescente);
		assertThat(idsDe(listar(aluno, "sort", "iniciadaEm,asc"))).as("asc").containsExactlyElementsOf(porIdCrescente);
		List<String> paginadas = new ArrayList<>();
		for (int pagina = 0; pagina < 3; pagina++) {
			paginadas.addAll(idsDe(listar(aluno, "size", 2, "page", pagina)));
		}
		assertThat(paginadas).as("três páginas de 2, sem repetir nem perder").containsExactlyElementsOf(porIdCrescente);
	}

	@Test
	void deve_aplicar_o_tamanho_padrao_o_maximo_e_a_pagina_alem_do_fim_como_nas_outras_listagens() {
		Usuario aluno = novoAluno();
		abrir(aluno, 1);
		abrir(aluno, 1);

		listar(aluno).then().statusCode(200).body("tamanho", equalTo(20));
		listar(aluno, "size", 1000).then().statusCode(200).body("tamanho", equalTo(50)).body("conteudo", hasSize(2));
		listar(aluno, "page", 7, "size", 2).then().statusCode(200).body("conteudo", hasSize(0)).body("pagina", equalTo(7))
				.body("totalElementos", equalTo(2)).body("totalPaginas", equalTo(1));
		listar(aluno, "page", "99999999999999999999").then().statusCode(200).body("conteudo", hasSize(0))
				.body("totalElementos", equalTo(2));
	}

	@Test
	void deve_dar_400_ao_parametro_invalido_sem_mexer_em_nada() {
		Usuario aluno = novoAluno();
		String id = abrir(aluno, 1);
		vencer(id);

		for (Object[] pedido : new Object[][] { { "size", 0 }, { "size", -1 }, { "size", "abc" }, { "page", -1 }, { "page", "x" },
				{ "sort", "nome" }, { "sort", "INICIADAEM" }, { "sort", "iniciadaEm,sideways" }, { "status", "finalizada" },
				{ "status", "XYZ" }, { "provaId", "abc" }, { "provaId", "11111111-1111-1111-1111-11111111111" } }) {
			Response resposta = listar(aluno, pedido);
			assertThat(resposta.statusCode()).as("%s=%s: %s", pedido[0], pedido[1], resposta.asString()).isEqualTo(400);
		}
		Response doisSorts = requisicaoCom(tokenDeAcesso(aluno)).queryParam("sort", "iniciadaEm,asc")
				.queryParam("sort", "iniciadaEm,desc").get(TENTATIVAS);
		assertThat(doisSorts.statusCode()).isEqualTo(400);
		assertThat((String) doisSorts.path("codigo")).isEqualTo("ORDENACAO_INVALIDA");
		assertThat(statusDaTentativa(id)).as("o 400 vem antes de qualquer expiração").isEqualTo("EM_ANDAMENTO");
	}

	// ----- filtros -----

	@Test
	void deve_filtrar_por_status_e_por_prova_e_dar_lista_vazia_para_prova_que_nao_existe() {
		Usuario aluno = novoAluno();
		String provaX = provaPublicadaCom(1);
		String provaY = provaPublicadaCom(1);
		String finalizada = iniciarId(aluno, provaX);
		finalizar(aluno, finalizada).then().statusCode(200);
		String aberta = iniciarId(aluno, provaY);
		String outraAberta = iniciarId(aluno, provaX);

		assertThat(idsDe(listar(aluno, "status", "FINALIZADA"))).containsExactly(finalizada);
		assertThat(idsDe(listar(aluno, "status", "EM_ANDAMENTO"))).containsExactlyInAnyOrder(aberta, outraAberta);
		assertThat(idsDe(listar(aluno, "status", "EXPIRADA"))).isEmpty();
		assertThat(idsDe(listar(aluno, "provaId", provaX))).containsExactlyInAnyOrder(finalizada, outraAberta);
		assertThat(idsDe(listar(aluno, "provaId", provaX, "status", "EM_ANDAMENTO"))).containsExactly(outraAberta);
		listar(aluno, "provaId", UUID.randomUUID().toString()).then().statusCode(200).body("conteudo", hasSize(0))
				.body("totalElementos", equalTo(0));
	}

	@Test
	void deve_responder_o_head_como_o_get_sem_corpo() {
		Usuario aluno = novoAluno();
		abrir(aluno, 1);

		Response head = requisicaoCom(tokenDeAcesso(aluno)).head(TENTATIVAS);

		assertThat(head.statusCode()).isEqualTo(200);
		assertThat(head.asString()).isEmpty();
	}

	// ----- a expiração antes de listar (Q18, D219) -----

	@Test
	void deve_expirar_e_gravar_a_vencida_do_proprio_aluno_antes_de_listar() {
		Usuario aluno = novoAluno();
		String id = abrir(aluno, 3);
		responder(aluno, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		vencer(id);

		Response resposta = listar(aluno);

		resposta.then().statusCode(200).body("conteudo[0].status", equalTo("EXPIRADA")).body("conteudo[0].acertos", equalTo(1))
				.body("conteudo[0].nota", equalTo(1)).body("conteudo[0].total", equalTo(3));
		Map<String, Object> linha = linhaDaTentativa(id);
		assertThat(linha.get("status")).as("a expiração ficou gravada").isEqualTo("EXPIRADA");
		assertThat(linha.get("finalizada_em")).as("o fim é o prazo (D88)").isEqualTo(linha.get("prazo_em"));
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	@Test
	void deve_deixar_em_andamento_a_que_ainda_esta_na_tolerancia_ao_listar() {
		Usuario aluno = novoAluno();
		String id = abrir(aluno, 1);
		voltarNoTempo(id, 180 * 60 + 1); // passou do prazo há cerca de um segundo; a tolerância é de 3
		Map<String, Object> antes = linhaDaTentativa(id);

		Response resposta = listar(aluno);

		resposta.then().statusCode(200).body("conteudo[0].status", equalTo("EM_ANDAMENTO"))
				.body("conteudo[0].finalizadaEm", nullValue());
		assertThat(linhaDaTentativa(id)).isEqualTo(antes);
		assertThat(eventosDa(id)).containsExactly("INICIADA");
	}

	@Test
	void deve_nunca_expirar_a_vencida_de_outro_aluno_ao_listar() {
		Usuario a = novoAluno();
		Usuario b = novoAluno();
		String doA = abrir(a, 1);
		String doB = abrir(b, 1);
		vencer(doA);
		vencer(doB);

		listar(a).then().statusCode(200).body("conteudo[0].status", equalTo("EXPIRADA"));

		assertThat(statusDaTentativa(doA)).isEqualTo("EXPIRADA");
		assertThat(statusDaTentativa(doB)).as("a de outro aluno não é tocada").isEqualTo("EM_ANDAMENTO");
		assertThat(eventosDa(doB)).containsExactly("INICIADA");
		listar(b).then().statusCode(200).body("conteudo[0].status", equalTo("EXPIRADA"));
		assertThat(statusDaTentativa(doB)).isEqualTo("EXPIRADA");
	}

	@Test
	void deve_expirar_tambem_no_head() {
		Usuario aluno = novoAluno();
		String id = abrir(aluno, 1);
		vencer(id);

		requisicaoCom(tokenDeAcesso(aluno)).head(TENTATIVAS).then().statusCode(200);

		assertThat(statusDaTentativa(id)).isEqualTo("EXPIRADA");
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	/**
	 * A tentativa que um pedido ao vivo segura é PULADA, sem esperar (D219): aparece como EM_ANDAMENTO nesta resposta (limitação
	 * registrada), e a listagem seguinte, com a trava solta, a expira.
	 */
	@Test
	void deve_listar_sem_esperar_a_tentativa_ocupada_e_expira_la_na_listagem_seguinte() throws Exception {
		Usuario aluno = novoAluno();
		String id = abrir(aluno, 1);
		vencer(id);

		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, id);
			Instant inicio = Instant.now();

			Response resposta = listar(aluno);

			assertThat(Duration.between(inicio, Instant.now())).as("não esperou a trava").isLessThan(Duration.ofSeconds(10));
			resposta.then().statusCode(200).body("conteudo[0].status", equalTo("EM_ANDAMENTO"));
			assertThat(statusDaTentativa(id)).isEqualTo("EM_ANDAMENTO");
			outra.rollback();
		}

		listar(aluno).then().statusCode(200).body("conteudo[0].status", equalTo("EXPIRADA"));
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	/** Listagens, finalizar e o job ao mesmo tempo sobre as mesmas vencidas: tudo 200, um só evento de encerramento. */
	@Test
	void deve_expirar_uma_vez_so_em_rodadas_de_listagens_finalizar_e_job_sobre_as_mesmas_vencidas() throws Exception {
		for (int rodada = 0; rodada < 5; rodada++) {
			Usuario aluno = novoAluno();
			List<String> ids = new ArrayList<>();
			for (int i = 0; i < 3; i++) {
				String id = abrir(aluno, 1);
				vencer(id);
				ids.add(id);
			}
			List<Callable<Object>> pedidos = new ArrayList<>();
			pedidos.add(() -> listar(aluno));
			pedidos.add(() -> listar(aluno));
			pedidos.add(() -> job.expirarVencidas());
			for (String id : ids) {
				pedidos.add(() -> finalizar(aluno, id));
			}

			List<Object> saidas = executarSimultaneamente(pedidos);

			for (Object saida : saidas) {
				if (saida instanceof Response resposta) {
					assertThat(resposta.statusCode()).as(resposta.asString()).isEqualTo(200);
				}
			}
			listar(aluno).then().statusCode(200).body("totalElementos", equalTo(3));
			for (String id : ids) {
				assertThat(statusDaTentativa(id)).isEqualTo("EXPIRADA");
				assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
			}
		}
	}

	// ----- sem N+1 -----

	/**
	 * Quantas instruções SQL o Hibernate preparou durante a requisição (inclusive a leitura do usuário pelo filtro de segurança). As
	 * estatísticas são ligadas só durante a medição, no mesmo SessionFactory do contexto compartilhado.
	 */
	private long instrucoesDe(Runnable requisicaoHttp) {
		Statistics estatisticas = fabrica.unwrap(SessionFactory.class).getStatistics();
		boolean antes = estatisticas.isStatisticsEnabled();
		estatisticas.setStatisticsEnabled(true);
		estatisticas.clear();
		try {
			requisicaoHttp.run();
			return estatisticas.getPrepareStatementCount();
		}
		finally {
			estatisticas.setStatisticsEnabled(antes);
		}
	}

	@Test
	void deve_usar_o_mesmo_numero_de_instrucoes_com_1_ou_com_6_tentativas_na_pagina() {
		Usuario poucas = novoAluno();
		abrir(poucas, 2);
		Usuario muitas = novoAluno();
		for (int i = 0; i < 6; i++) {
			String id = abrir(muitas, 2);
			responder(muitas, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
			if (i % 2 == 0) {
				finalizar(muitas, id).then().statusCode(200);
			}
		}

		// as duas páginas vêm CHEIAS (size igual ao total), então as duas fazem a consulta de contagem
		long comUma = instrucoesDe(() -> listar(poucas, "size", 1).then().statusCode(200).body("conteudo", hasSize(1)));
		long comSeis = instrucoesDe(() -> listar(muitas, "size", 6).then().statusCode(200).body("conteudo", hasSize(6)));

		assertThat(comSeis).as("com 6 itens e com 1, o mesmo número de instruções: nada por item").isEqualTo(comUma);
	}

}
