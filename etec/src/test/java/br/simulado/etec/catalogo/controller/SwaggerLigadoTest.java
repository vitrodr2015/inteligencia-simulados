package br.simulado.etec.catalogo.controller;

import static org.hamcrest.Matchers.aMapWithSize;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

/** Com o Swagger ligado (como SWAGGER_ENABLED=true): a documentação responde e a Matéria aparece. */
@SpringBootTest(properties = { "springdoc.api-docs.enabled=true", "springdoc.swagger-ui.enabled=true" })
@AutoConfigureMockMvc
class SwaggerLigadoTest {

	@Autowired
	private MockMvc mockMvc;

	@Test
	void deve_responder_200_com_a_materia_quando_o_swagger_esta_ligado() throws Exception {
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath("$.paths['/api/v1/materias']").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias/{id}']").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias/{id}/disable']").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias/{id}/enable']").exists())
				.andExpect(jsonPath("$.components.schemas.MateriaResponse").exists());
	}

	/** O SomenteJsonConfig remove o conversor de YAML do Spring MVC; a rota .yaml do springdoc tem de continuar funcionando. */
	@Test
	void deve_responder_200_em_yaml_quando_pede_api_docs_yaml_com_o_somente_json_ativo() throws Exception {
		mockMvc.perform(get("/v3/api-docs.yaml")).andExpect(status().isOk())
				.andExpect(content().string(containsString("/api/v1/materias")))
				.andExpect(content().string(containsString("openapi:")));
	}

	@Test
	void deve_documentar_os_status_da_rota_e_os_da_cadeia_de_seguranca() throws Exception {
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath("$.paths['/api/v1/materias'].post.responses.201").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias'].post.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias'].post.responses.409").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias/{id}'].delete.responses.204").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias/{id}'].get.responses.401").exists())
				.andExpect(jsonPath("$.paths['/api/v1/materias/{id}'].get.responses.403").exists());
	}

	@Test
	void deve_documentar_a_listagem_com_200_e_400_e_parametros_sem_example() throws Exception {
		String listagem = "$.paths['/api/v1/materias'].get";
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath(listagem + ".responses.200").exists())
				.andExpect(jsonPath(listagem + ".responses.400").exists())
				.andExpect(jsonPath(listagem + ".responses.401").exists())
				.andExpect(jsonPath(listagem + ".responses.403").exists())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='nome')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='ativo')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='page')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='size')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='sort')].description").isNotEmpty())
				// "Try it out" envia o valor de um example como filtro: nenhum parâmetro da listagem pode ter example
				.andExpect(jsonPath(listagem + ".parameters[?(@.example)]").isEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.schema.example)]").isEmpty())
				.andExpect(jsonPath("$.components.schemas.PaginaResponseMateriaResponse").exists());
	}

	/** O corpo do PUT de resposta tem um Optional por baixo (omitido é 400, null é em branco): o esquema tem de dizer isso. */
	@Test
	void deve_documentar_a_alternativa_da_resposta_como_obrigatoria_nula_e_de_a_a_e() throws Exception {
		String corpo = "$.components.schemas.RespostaRequest";
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath(corpo + ".required", hasItem("alternativa")))
				.andExpect(jsonPath(corpo + ".required", not(hasItem("tempoGastoMs"))))
				.andExpect(jsonPath(corpo + ".properties.alternativa.type", containsInAnyOrder("string", "null")))
				.andExpect(jsonPath(corpo + ".properties.alternativa.pattern").value("^[A-E]$"))
				.andExpect(jsonPath(corpo + ".properties.alternativa.description").isNotEmpty())
				.andExpect(jsonPath(corpo + ".properties.tempoGastoMs.type", containsInAnyOrder("integer", "null")))
				.andExpect(jsonPath(corpo + ".properties.tempoGastoMs.minimum").value(0))
				// a saída: os dois podem ser null
				.andExpect(jsonPath("$.components.schemas.RespostaDaTentativaResponse.properties.alternativa.type",
						containsInAnyOrder("string", "null")))
				.andExpect(jsonPath("$.components.schemas.RespostaDaTentativaResponse.properties.tempoGastoMs.type",
						containsInAnyOrder("integer", "null")));
	}

	@Test
	void deve_documentar_o_finalizar_e_o_resultado_com_os_status_que_o_codigo_devolve() throws Exception {
		String finalizar = "$.paths['/api/v1/tentativas/{id}/finalizar'].post";
		String resultado = "$.paths['/api/v1/tentativas/{id}/resultado'].get";
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath(finalizar + ".responses.200").exists())
				.andExpect(jsonPath(finalizar + ".responses.400").exists())
				.andExpect(jsonPath(finalizar + ".responses.404").exists())
				.andExpect(jsonPath(finalizar + ".responses.409").doesNotExist())
				.andExpect(jsonPath(resultado + ".responses.200").exists())
				.andExpect(jsonPath(resultado + ".responses.404").exists())
				.andExpect(jsonPath(resultado + ".responses.409").exists())
				.andExpect(jsonPath("$.components.schemas.TentativaFinalizadaResponse.properties.acertos").exists())
				.andExpect(jsonPath("$.components.schemas.ResultadoResponse.properties.itens").exists())
				.andExpect(jsonPath("$.components.schemas.ItemDoResultadoResponse.properties.gabarito").exists())
				.andExpect(jsonPath("$.components.schemas.ItemDoResultadoResponse.properties.alternativaMarcada.type",
						containsInAnyOrder("string", "null")));
	}

	/** D216, D217: a página e o item do histórico. O item tem EXATAMENTE os campos do resumo, e nenhum campo de prova, questão ou gabarito. */
	@Test
	void deve_documentar_o_historico_com_a_pagina_e_o_resumo_sem_campo_que_nao_seja_dele() throws Exception {
		String rota = "$.paths['/api/v1/tentativas'].get";
		String pagina = "$.components.schemas.PaginaResponseTentativaResumoResponse";
		String resumo = "$.components.schemas.TentativaResumoResponse";
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath(rota + ".responses.200").exists())
				.andExpect(jsonPath(rota + ".responses.400").exists())
				.andExpect(jsonPath(rota + ".responses.401").exists())
				.andExpect(jsonPath(rota + ".responses.403").exists())
				.andExpect(jsonPath(rota + ".parameters[?(@.name=='status')].description").isNotEmpty())
				.andExpect(jsonPath(rota + ".parameters[?(@.name=='provaId')].description").isNotEmpty())
				.andExpect(jsonPath(rota + ".parameters[?(@.name=='page')].description").isNotEmpty())
				.andExpect(jsonPath(rota + ".parameters[?(@.name=='size')].description").isNotEmpty())
				.andExpect(jsonPath(rota + ".parameters[?(@.name=='sort')].description").isNotEmpty())
				.andExpect(jsonPath(rota + ".parameters[?(@.name=='requisicao')]").isEmpty())
				.andExpect(jsonPath(rota + ".parameters[?(@.example)]").isEmpty())
				// o envelope
				.andExpect(jsonPath(pagina + ".properties", aMapWithSize(5)))
				.andExpect(jsonPath(pagina + ".properties.conteudo.items['$ref']").value("#/components/schemas/TentativaResumoResponse"))
				// o item: exatamente os dez campos do resumo
				.andExpect(jsonPath(resumo + ".properties", aMapWithSize(10)))
				.andExpect(jsonPath(resumo + ".properties", hasKey("id")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("provaId")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("tituloDaProva")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("status")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("iniciadaEm")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("prazoEm")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("finalizadaEm")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("acertos")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("nota")))
				.andExpect(jsonPath(resumo + ".properties", hasKey("total")))
				.andExpect(jsonPath(resumo + ".properties.finalizadaEm.type", containsInAnyOrder("string", "null")))
				.andExpect(jsonPath(resumo + ".properties.acertos.type", containsInAnyOrder("integer", "null")))
				.andExpect(jsonPath(resumo + ".properties.nota.type", containsInAnyOrder("integer", "null")))
				.andExpect(jsonPath(resumo + ".properties.total.type").value("integer"));
	}

	/** O gabarito só existe no esquema do resultado: nenhuma outra saída do aluno o declara (D75). */
	@Test
	void deve_declarar_gabarito_explicacao_e_acerto_so_no_esquema_do_resultado() throws Exception {
		for (String esquema : new String[] { "TentativaResponse", "QuestaoDaTentativaResponse", "RespostaDaTentativaResponse",
				"TentativaFinalizadaResponse", "ResultadoResponse", "TentativaResumoResponse" }) {
			for (String proibida : new String[] { "gabarito", "explicacao", "acertou", "correta" }) {
				mockMvc.perform(get("/v3/api-docs"))
						.andExpect(jsonPath("$.components.schemas." + esquema + ".properties." + proibida).doesNotExist());
			}
		}
	}

	@Test
	void deve_servir_a_interface_do_swagger_mesmo_com_add_mappings_false() throws Exception {
		mockMvc.perform(get("/swagger-ui/index.html")).andExpect(status().isOk())
				.andExpect(content().string(containsString("swagger")));
	}


	@Test
	void deve_documentar_as_rotas_do_subtopico_e_o_schema_de_saida() throws Exception {
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos']").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}']").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}/disable']").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}/enable']").exists())
				.andExpect(jsonPath("$.components.schemas.SubtopicoResponse").exists())
				.andExpect(jsonPath("$.components.schemas.SubtopicoResponse.properties.materiaId").exists())
				.andExpect(jsonPath("$.components.schemas.PaginaResponseSubtopicoResponse").exists());
	}

	@Test
	void deve_documentar_so_os_status_que_o_codigo_devolve_hoje_no_subtopico() throws Exception {
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos'].post.responses.201").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos'].post.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos'].post.responses.409").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos'].get.responses.200").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos'].get.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}'].put.responses.409").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}'].delete.responses.204").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}/enable'].patch.responses.409").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}'].get.responses.401").exists())
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}'].get.responses.403").exists());
	}

	@Test
	void deve_documentar_os_filtros_e_o_sort_da_listagem_do_subtopico_sem_example() throws Exception {
		String listagem = "$.paths['/api/v1/subtopicos'].get";
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='materiaId')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='nome')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='ativo')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='page')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='size')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='sort')].description").isNotEmpty())
				// a requisição servlet é só para ler o sort cru: não aparece como parâmetro
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='requisicao')]").isEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.example)]").isEmpty());
	}

	@Test
	void deve_documentar_o_409_de_materia_com_subtopicos_no_delete_da_materia() throws Exception {
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath("$.paths['/api/v1/materias/{id}'].delete.responses.409").exists());
	}

	@Test
	void deve_manter_o_sort_da_listagem_de_materias_documentado_sem_expor_a_requisicao() throws Exception {
		String listagem = "$.paths['/api/v1/materias'].get";
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='sort')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='requisicao')]").isEmpty());
	}

	@Test
	void deve_documentar_as_tres_rotas_da_prova_e_o_schema_de_saida_sem_o_programa() throws Exception {
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas'].post.responses.201").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas'].post.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas'].post.responses.409").exists())
				.andExpect(jsonPath("$.paths['/api/v1/provas'].get.responses.200").exists())
				.andExpect(jsonPath("$.paths['/api/v1/provas'].get.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/provas/{id}'].get.responses.200").exists())
				.andExpect(jsonPath("$.paths['/api/v1/provas/{id}'].get.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/provas/{id}'].get.responses.404").exists())
				.andExpect(jsonPath("$.paths['/api/v1/provas/{id}'].get.responses.401").exists())
				.andExpect(jsonPath("$.paths['/api/v1/provas/{id}'].get.responses.403").exists())
				.andExpect(jsonPath("$.components.schemas.ProvaResponse").exists())
				.andExpect(jsonPath("$.components.schemas.ProvaResponse.properties.programa").doesNotExist())
				.andExpect(jsonPath("$.components.schemas.ProvaResponse.properties.quantidadeQuestoes").exists())
				.andExpect(jsonPath("$.components.schemas.ProvaRequest").exists())
				.andExpect(jsonPath("$.components.schemas.PaginaResponseProvaDeLeitura.properties.conteudo.items.$ref")
						.value("#/components/schemas/ProvaDeLeitura"))
				.andExpect(jsonPath("$.components.schemas.ProvaDeLeitura.oneOf[*].$ref").value(
						org.hamcrest.Matchers.containsInAnyOrder("#/components/schemas/ProvaResponse",
								"#/components/schemas/ProvaDoAlunoResponse")))
				.andExpect(jsonPath("$.components.schemas.ProvaDoAlunoResponse.properties.keys()").value(
						org.hamcrest.Matchers.containsInAnyOrder("id", "titulo", "banca", "ano", "semestre", "duracaoMinutos",
								"quantidadeQuestoes", "fonteUrl", "publicadaEm")));
	}

	@Test
	void deve_documentar_a_edicao_e_o_gabarito_em_lote_com_o_aviso_de_que_o_put_apaga_o_gabarito() throws Exception {
		String prova = "$.paths['/api/v1/admin/provas/{id}'].put";
		String questao = "$.paths['/api/v1/admin/questoes/{id}'].put";
		String gabarito = "$.paths['/api/v1/admin/provas/{id}/gabarito'].put";
		var documento = mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
		for (String operacao : new String[] { prova, questao, gabarito }) {
			for (String codigo : new String[] { "200", "400", "404", "409" }) {
				documento.andExpect(jsonPath(operacao + ".responses." + codigo).exists());
			}
			documento.andExpect(jsonPath(operacao + ".responses.401").exists())
					.andExpect(jsonPath(operacao + ".responses.403").exists())
					.andExpect(jsonPath(operacao + ".responses.201").doesNotExist());
		}
		documento
				.andExpect(jsonPath(questao + ".description")
						.value(org.hamcrest.Matchers.containsString("omite o gabarito APAGA o gabarito")))
				.andExpect(jsonPath("$.components.schemas.QuestaoAtualizacaoRequest.properties.gabarito.description")
						.value(org.hamcrest.Matchers.containsString("APAGA")))
				.andExpect(jsonPath("$.components.schemas.GabaritoRequest").exists())
				.andExpect(jsonPath("$.components.schemas.ItemDoGabaritoRequest").exists())
				.andExpect(jsonPath("$.components.schemas.GabaritoResponse.properties.atualizadas").exists());
	}

	@Test
	void deve_documentar_o_publicar_da_prova_sem_corpo_com_os_motivos_de_pendencia() throws Exception {
		String publicar = "$.paths['/api/v1/provas/{id}/publish'].patch";
		var documento = mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
		for (String codigo : new String[] { "200", "400", "404", "409" }) {
			documento.andExpect(jsonPath(publicar + ".responses." + codigo).exists());
		}
		documento.andExpect(jsonPath(publicar + ".responses.401").exists())
				.andExpect(jsonPath(publicar + ".requestBody").doesNotExist());
		for (br.simulado.etec.catalogo.service.QuestaoService.MotivoDePendencia motivo : br.simulado.etec.catalogo.service.QuestaoService.MotivoDePendencia
				.values()) {
			documento.andExpect(jsonPath(publicar + ".description")
					.value(org.hamcrest.Matchers.containsString(motivo.name())));
		}
	}

	@Test
	void deve_documentar_os_filtros_e_o_sort_da_listagem_de_provas_sem_example() throws Exception {
		String listagem = "$.paths['/api/v1/provas'].get";
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='ano')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='semestre')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='status')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='page')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='size')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='sort')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='requisicao')]").isEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.example)]").isEmpty());
	}

	@Test
	void deve_documentar_as_duas_rotas_da_questao_e_o_schema_de_saida_sem_programa_nem_tipo() throws Exception {
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas/{id}/questoes'].post.responses.201").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas/{id}/questoes'].post.responses.200").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas/{id}/questoes'].post.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas/{id}/questoes'].post.responses.404").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/provas/{id}/questoes'].post.responses.409").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/questoes/{id}'].get.responses.200").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/questoes/{id}'].get.responses.400").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/questoes/{id}'].get.responses.404").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/questoes/{id}'].get.parameters[?(@.name=='versao')].description").isNotEmpty())
				.andExpect(jsonPath("$.paths['/api/v1/admin/questoes/{id}'].get.responses.401").exists())
				.andExpect(jsonPath("$.paths['/api/v1/admin/questoes/{id}'].get.responses.403").exists())
				.andExpect(jsonPath("$.components.schemas.QuestaoResponse").exists())
				.andExpect(jsonPath("$.components.schemas.QuestaoResponse.properties.programa").doesNotExist())
				.andExpect(jsonPath("$.components.schemas.QuestaoResponse.properties.tipo").doesNotExist())
				.andExpect(jsonPath("$.components.schemas.QuestaoResponse.properties.alternativas").exists())
				.andExpect(jsonPath("$.components.schemas.QuestaoRequest.properties.programa").doesNotExist())
				.andExpect(jsonPath("$.components.schemas.QuestaoRequest.properties.tipo").doesNotExist())
				.andExpect(jsonPath("$.components.schemas.AlternativaRequest").exists());
	}

	@Test
	void deve_documentar_a_listagem_de_questoes_com_filtros_sort_e_sem_example() throws Exception {
		String listagem = "$.paths['/api/v1/admin/questoes'].get";
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath(listagem + ".responses.200").exists())
				.andExpect(jsonPath(listagem + ".responses.400").exists())
				.andExpect(jsonPath(listagem + ".responses.404").doesNotExist())
				.andExpect(jsonPath(listagem + ".responses.401").exists())
				.andExpect(jsonPath(listagem + ".responses.403").exists())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='provaId')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='subtopicoId')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='status')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='page')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='size')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='sort')].description").isNotEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.name=='requisicao')]").isEmpty())
				.andExpect(jsonPath(listagem + ".parameters[?(@.example)]").isEmpty())
				.andExpect(jsonPath("$.components.schemas.PaginaResponseQuestaoResponse").exists())
				.andExpect(jsonPath("$.components.schemas.ProvaResponse.properties.questoesCadastradas.description").isNotEmpty());
	}

	@Test
	void deve_documentar_a_importacao_com_200_400_409_413_e_os_schemas() throws Exception {
		String importacao = "$.paths['/api/v1/admin/importacoes'].post";
		mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
				.andExpect(jsonPath(importacao + ".responses.200").exists())
				.andExpect(jsonPath(importacao + ".responses.400").exists())
				.andExpect(jsonPath(importacao + ".responses.409").exists())
				.andExpect(jsonPath(importacao + ".responses.413").exists())
				.andExpect(jsonPath(importacao + ".responses.201").doesNotExist())
				.andExpect(jsonPath(importacao + ".responses.401").exists())
				.andExpect(jsonPath(importacao + ".responses.403").exists())
				.andExpect(jsonPath("$.components.schemas.ImportacaoRequest.properties.provaId").exists())
				.andExpect(jsonPath("$.components.schemas.ImportacaoRequest.properties.questoes.maxItems").value(100))
				.andExpect(jsonPath("$.components.schemas.ImportacaoResponse.properties.questoesIgnoradas").exists());
	}

	@Test
	void deve_documentar_o_409_de_subtopico_com_questoes_no_delete_do_subtopico() throws Exception {
		mockMvc.perform(get("/v3/api-docs"))
				.andExpect(jsonPath("$.paths['/api/v1/subtopicos/{id}'].delete.responses.409").exists());
	}

	@Test
	void deve_documentar_a_nova_versao_e_a_publicacao_avulsa_sem_corpo_com_os_codigos_de_recusa() throws Exception {
		String versoes = "$.paths['/api/v1/admin/questoes/{id}/versoes'].post";
		String publicar = "$.paths['/api/v1/admin/questoes/{id}/publish'].patch";
		var documento = mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
		for (String codigo : new String[] { "201", "400", "404", "409" }) {
			documento.andExpect(jsonPath(versoes + ".responses." + codigo).exists());
		}
		for (String codigo : new String[] { "200", "400", "404", "409" }) {
			documento.andExpect(jsonPath(publicar + ".responses." + codigo).exists());
		}
		for (String rota : new String[] { versoes, publicar }) {
			documento.andExpect(jsonPath(rota + ".responses.401").exists())
					.andExpect(jsonPath(rota + ".requestBody").doesNotExist());
		}
		documento.andExpect(jsonPath(versoes + ".responses.200").doesNotExist())
				.andExpect(jsonPath(versoes + ".responses.409.description")
						.value(org.hamcrest.Matchers.containsString("QUESTAO_COM_RASCUNHO")));
		for (String codigo : new String[] { "PROVA_NAO_PUBLICADA", "QUESTAO_SEM_RASCUNHO", "QUESTAO_COM_PENDENCIAS" }) {
			documento.andExpect(jsonPath(publicar + ".responses.409.description")
					.value(org.hamcrest.Matchers.containsString(codigo)));
		}
	}

	@Test
	void deve_documentar_os_dois_deletes_com_204_400_404_409_e_os_codigos_de_recusa() throws Exception {
		String questao = "$.paths['/api/v1/admin/questoes/{id}'].delete";
		String prova = "$.paths['/api/v1/admin/provas/{id}'].delete";
		var documento = mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
		for (String rota : new String[] { questao, prova }) {
			for (String codigo : new String[] { "204", "400", "404", "409" }) {
				documento.andExpect(jsonPath(rota + ".responses." + codigo).exists());
			}
			documento.andExpect(jsonPath(rota + ".responses.200").doesNotExist())
					.andExpect(jsonPath(rota + ".responses.401").exists())
					.andExpect(jsonPath(rota + ".requestBody").doesNotExist());
		}
		for (String codigo : new String[] { "QUESTAO_SEM_RASCUNHO", "PROVA_NAO_EDITAVEL" }) {
			documento.andExpect(jsonPath(questao + ".responses.409.description")
					.value(org.hamcrest.Matchers.containsString(codigo)));
		}
		for (String codigo : new String[] { "PROVA_NAO_EDITAVEL", "PROVA_COM_QUESTOES_PUBLICADAS" }) {
			documento.andExpect(jsonPath(prova + ".responses.409.description")
					.value(org.hamcrest.Matchers.containsString(codigo)));
		}
	}

	/**
	 * Sprint 4, fatia 0 (D224): o front gera o cliente do OpenAPI, então os erros que a API devolve de verdade estão nele, todos com
	 * o ErrorResponse: 401 e 403 (cadeia de segurança) em toda rota autenticada, 429 só nas rotas com limite de tentativas, 503
	 * RECURSO_OCUPADO com Retry-After em toda rota que usa o banco. Nada é documentado onde a rota não o devolve.
	 */
	@Test
	void deve_documentar_401_403_429_e_503_com_o_error_response_so_nas_rotas_que_os_devolvem() throws Exception {
		String erro = "#/components/schemas/ErrorResponse";
		var documento = mockMvc.perform(get("/v3/api-docs")).andExpect(status().isOk());

		String leitura = "$.paths['/api/v1/materias/{id}'].get";
		for (String codigo : new String[] { "401", "403", "503" }) {
			documento.andExpect(jsonPath(leitura + ".responses." + codigo + ".content['application/json'].schema['$ref']").value(erro));
		}
		documento.andExpect(jsonPath(leitura + ".responses.503.headers['Retry-After']").exists())
				.andExpect(jsonPath(leitura + ".responses.429").doesNotExist());

		for (String rota : new String[] { "register", "signin", "refresh", "logout" }) {
			String operacao = "$.paths['/api/v1/auth/" + rota + "'].post";
			documento.andExpect(jsonPath(operacao + ".responses.429.content['application/json'].schema['$ref']").value(erro))
					.andExpect(jsonPath(operacao + ".responses.429.headers['Retry-After']").exists())
					.andExpect(jsonPath(operacao + ".responses.503.content['application/json'].schema['$ref']").value(erro))
					.andExpect(jsonPath(operacao + ".responses.403").doesNotExist());
		}
		String senha = "$.paths['/api/v1/me/senha'].post";
		for (String codigo : new String[] { "401", "403", "429", "503" }) {
			documento.andExpect(jsonPath(senha + ".responses." + codigo).exists());
		}

		// a única rota sem login e sem banco: nenhum erro de segurança, de limite nem de banco ocupado
		String termos = "$.paths['/api/v1/termos/vigente'].get";
		for (String codigo : new String[] { "401", "403", "429", "503" }) {
			documento.andExpect(jsonPath(termos + ".responses." + codigo).doesNotExist());
		}
	}

}
