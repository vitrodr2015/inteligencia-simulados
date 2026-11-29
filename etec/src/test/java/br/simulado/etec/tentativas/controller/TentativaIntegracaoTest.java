package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/** Iniciar, o snapshot, ler e expirar (contrato, seção 6; D192 a D199), contra MySQL real. */
@ExtendWith(OutputCaptureExtension.class)
class TentativaIntegracaoTest extends AbstractTentativaIntegrationTest {

	private static final List<String> CAMPOS = List.of("id", "provaId", "status", "iniciadaEm", "prazoEm",
			"tempoRestanteSegundos", "finalizadaEm", "nota", "questoes", "respostas");

	private static final List<String> CAMPOS_DA_QUESTAO = List.of("ordem", "questaoId", "versao", "textoApoio", "grupoApoio",
			"enunciado", "imagemUrl", "alternativas");

	/** Os campos da resposta sem o tempo, que anda entre um pedido e outro. */
	private static Map<String, Object> semOTempo(Response resposta) {
		Map<String, Object> corpo = new LinkedHashMap<>(resposta.jsonPath().getMap("$"));
		corpo.remove("tempoRestanteSegundos");
		return corpo;
	}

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

	// ----- iniciar -----

	@Test
	void deve_criar_a_tentativa_com_201_location_datas_do_servidor_e_os_campos_na_ordem_do_contrato() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(3);
		Instant antes = Instant.now().minusMillis(1);

		Response resposta = iniciar(aluno, prova);

		resposta.then().statusCode(201).body("provaId", equalTo(prova)).body("status", equalTo("EM_ANDAMENTO"))
				.body("finalizadaEm", nullValue()).body("nota", nullValue()).body("respostas", empty());
		String id = resposta.path("id");
		assertThat(resposta.header("Location")).isEqualTo(TENTATIVAS + "/" + id);
		assertThat(resposta.jsonPath().getMap("$").keySet()).containsExactlyElementsOf(cast(CAMPOS));
		Instant inicio = Instant.parse(resposta.path("iniciadaEm"));
		assertThat(inicio).isBetween(antes, Instant.now().plusMillis(1));
		assertThat((String) resposta.path("iniciadaEm")).matches(DATA_HORA);
		assertThat(Instant.parse(resposta.path("prazoEm"))).isEqualTo(inicio.plus(Duration.ofMinutes(180)));
		assertThat((Integer) resposta.path("tempoRestanteSegundos")).isEqualTo(180 * 60);
		List<Map<String, Object>> questoes = resposta.path("questoes");
		assertThat(questoes).hasSize(3).allSatisfy(questao -> {
			assertThat(questao.keySet()).containsExactlyElementsOf(CAMPOS_DA_QUESTAO);
			assertThat(questao.get("versao")).isEqualTo(1);
		});
		assertThat(questoes).extracting(q -> q.get("ordem")).containsExactly(1, 2, 3);
		assertThat(questoes).extracting(q -> q.get("enunciado")).containsExactly("Questão 1", "Questão 2", "Questão 3");
		resposta.then().body("questoes[0].alternativas.letra", contains("A", "B", "C", "D", "E"))
				.body("questoes[0].alternativas.texto", contains("um", "dois", "três", "quatro", "cinco"));
		assertThat(eventosDa(id)).containsExactly("INICIADA");
		assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM tentativa_questao WHERE tentativa_id = ?", Integer.class,
				idInternoDaTentativa(id))).isEqualTo(3);

		Response lida = ler(aluno, id);
		lida.then().statusCode(200);
		assertThat(lida.jsonPath().getMap("$").keySet()).containsExactlyElementsOf(cast(CAMPOS));
		assertThat(semOTempo(lida)).isEqualTo(semOTempo(resposta));
		assertThat((Integer) lida.path("tempoRestanteSegundos")).isBetween(180 * 60 - 30, 180 * 60);
	}

	private static List<Object> cast(List<String> campos) {
		return new ArrayList<>(campos);
	}

	@Test
	void deve_nunca_mostrar_ao_aluno_gabarito_nem_explicacao_nem_o_que_e_do_admin() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String prova = novaProva(1);
		String corpo = corpo(subtopico, 1, "Enunciado visível");
		cadastrar(prova, corpo.substring(0, corpo.length() - 1)
				+ ",\"gabarito\":\"C\",\"dificuldade\":\"DIFICIL\",\"explicacao\":\"SEGREDO DA EXPLICACAO\"}").then().statusCode(201);
		publicar(prova).then().statusCode(200);

		Response criada = iniciar(aluno, prova);
		Response lida = ler(aluno, criada.path("id"));
		vencer(criada.path("id"));
		Response expirada = ler(aluno, criada.path("id"));

		expirada.then().statusCode(200).body("status", equalTo("EXPIRADA"));
		for (Response resposta : List.of(criada, lida, expirada)) {
			assertThat(todasAsChaves(resposta.jsonPath().getMap("$"), new LinkedHashSet<>())).doesNotContain("gabarito",
					"explicacao", "correta", "acertou", "dificuldade", "subtopicoId", "hash", "usuarioId");
			assertThat(resposta.asString()).doesNotContain("SEGREDO", "DIFICIL", subtopico);
			List<Map<String, Object>> questoes = resposta.path("questoes");
			assertThat(questoes.get(0).keySet()).containsExactlyElementsOf(CAMPOS_DA_QUESTAO);
			List<Map<String, Object>> alternativas = resposta.path("questoes[0].alternativas");
			assertThat(alternativas).allSatisfy(a -> assertThat(a.keySet()).containsExactly("letra", "texto"));
		}
	}

	@Test
	void deve_ignorar_datas_status_e_nota_enviados_pelo_cliente() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(1);

		Response resposta = requisicaoCom(tokenDeAcesso(aluno))
				.body("{\"provaId\":\"" + prova + "\",\"iniciadaEm\":\"2000-01-01T00:00:00.000Z\","
						+ "\"prazoEm\":\"2099-01-01T00:00:00.000Z\",\"status\":\"FINALIZADA\",\"nota\":50,\"id\":\"" + UUID.randomUUID()
						+ "\"}")
				.post(TENTATIVAS);

		resposta.then().statusCode(201).body("status", equalTo("EM_ANDAMENTO")).body("nota", nullValue());
		Instant inicio = Instant.parse(resposta.path("iniciadaEm"));
		assertThat(inicio).isAfter(Instant.now().minusSeconds(60));
		assertThat(Instant.parse(resposta.path("prazoEm"))).isEqualTo(inicio.plus(Duration.ofMinutes(180)));
	}

	@Test
	void deve_dar_o_mesmo_400_para_prova_inexistente_e_para_prova_em_rascunho_sem_gravar_nada() {
		Usuario aluno = novoAluno();
		String rascunho = novaProva(1);
		importarProntas(rascunho, criarSubtopico(), 1, 1);

		List<Response> respostas = List.of(iniciar(aluno, rascunho), iniciar(aluno, UUID.randomUUID().toString()));

		for (Response resposta : respostas) {
			verificarErro(resposta, 400, "Bad Request", "VALIDACAO_FALHOU");
			resposta.then().body("campos", hasSize(1)).body("campos[0].campo", equalTo("provaId"))
					.body("campos[0].mensagem", equalTo("Prova não encontrada."));
		}
		assertThat(tentativasDe(aluno)).isZero();
	}

	@Test
	void deve_dar_400_de_formato_para_corpo_sem_prova_com_id_malformado_ou_ilegivel() {
		Usuario aluno = novoAluno();
		String token = tokenDeAcesso(aluno);

		Response semProva = requisicaoCom(token).body("{}").post(TENTATIVAS);
		verificarErro(semProva, 400, "Bad Request", "VALIDACAO_FALHOU");
		semProva.then().body("campos[0].campo", equalTo("provaId"));
		verificarErro(requisicaoCom(token).body("{\"provaId\":\"abc\"}").post(TENTATIVAS), 400, "Bad Request",
				"CORPO_ILEGIVEL");
		verificarErro(requisicaoCom(token).body("{\"provaId\":").post(TENTATIVAS), 400, "Bad Request", "CORPO_ILEGIVEL");
		assertThat(tentativasDe(aluno)).isZero();
	}

	@Test
	void deve_dar_409_com_o_id_da_aberta_so_para_o_mesmo_aluno_na_mesma_prova() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String prova = provaPublicadaCom(subtopico, 1);
		String outraProva = provaPublicadaCom(subtopico, 1);
		String aberta = iniciarId(aluno, prova);

		Response repetida = iniciar(aluno, prova);

		verificarErro(repetida, 409, "Conflict", "TENTATIVA_EM_ANDAMENTO");
		repetida.then().body("detalhes.tentativaId", equalTo(aberta));
		assertThat(tentativasDe(aluno)).isEqualTo(1);
		iniciarId(aluno, outraProva);
		iniciarId(novoAluno(), prova);
		assertThat(abertasDe(aluno)).isEqualTo(2);
	}

	@Test
	void deve_manter_o_409_enquanto_a_aberta_esta_na_tolerancia_com_tempo_restante_zero() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(1);
		String id = iniciarId(aluno, prova);
		// o prazoEm passa a ser o instante do início: já passou, mas há 3 segundos de tolerância
		voltarNoTempo(id, 180 * 60);

		Response lida = ler(aluno, id);
		Response nova = iniciar(aluno, prova);

		lida.then().statusCode(200).body("status", equalTo("EM_ANDAMENTO")).body("tempoRestanteSegundos", equalTo(0))
				.body("finalizadaEm", nullValue()).body("nota", nullValue());
		nova.then().statusCode(409).body("detalhes.tentativaId", equalTo(id));
		assertThat(eventosDa(id)).containsExactly("INICIADA");
	}

	@Test
	void deve_expirar_a_vencida_e_criar_outra_quando_o_aluno_inicia_de_novo() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(2);
		String antiga = iniciarId(aluno, prova);
		vencer(antiga);

		String nova = iniciarId(aluno, prova);

		assertThat(nova).isNotEqualTo(antiga);
		Map<String, Object> linha = linhaDaTentativa(antiga);
		assertThat(linha.get("status")).isEqualTo("EXPIRADA");
		assertThat(linha.get("nota")).isEqualTo(0);
		assertThat(linha.get("finalizada_em")).isEqualTo(linha.get("prazo_em"));
		assertThat(eventosDa(antiga)).containsExactly("INICIADA", "EXPIRADA");
		assertThat(eventosDa(nova)).containsExactly("INICIADA");
		assertThat(abertasDe(aluno)).isEqualTo(1);
	}

	// ----- o GET que escreve -----

	@Test
	void deve_gravar_a_expiracao_feita_pelo_get_antes_de_responder_expirada() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(2));
		vencer(id);

		Response lida = ler(aluno, id);

		lida.then().statusCode(200).body("status", equalTo("EXPIRADA")).body("tempoRestanteSegundos", nullValue())
				.body("nota", equalTo(0));
		assertThat((String) lida.path("finalizadaEm")).isEqualTo(lida.path("prazoEm"));
		// no banco, lido por fora da aplicação: a escrita foi confirmada
		Map<String, Object> linha = linhaDaTentativa(id);
		assertThat(linha.get("status")).isEqualTo("EXPIRADA");
		assertThat(linha.get("nota")).isEqualTo(0);
		assertThat(linha.get("finalizada_em")).isEqualTo(linha.get("prazo_em"));
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");

		Response deNovo = ler(aluno, id);
		assertThat(deNovo.asString()).isEqualTo(lida.asString());
		assertThat(linhaDaTentativa(id)).isEqualTo(linha);
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	@Test
	void deve_manter_a_expiracao_gravada_mesmo_quando_o_resto_do_pedido_falha() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(2);
		String id = iniciarId(aluno, prova);
		vencer(id);
		arquivarNoBanco(prova, 2);

		verificarErro(iniciar(aluno, prova), 500, "Internal Server Error", "ERRO_INTERNO");

		assertThat(statusDaTentativa(id)).isEqualTo("EXPIRADA");
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
		assertThat(tentativasDe(aluno)).isEqualTo(1);
	}

	private void arquivarNoBanco(String prova, int numero) {
		assertThat(jdbc.update("UPDATE questao_versao v JOIN questao q ON q.id = v.questao_id SET v.status = 'ARQUIVADA' "
				+ "WHERE q.prova_id = ? AND q.numero = ? AND v.status = 'PUBLICADA'", idInternoDaProva(prova), numero))
				.isEqualTo(1);
	}

	// ----- snapshot -----

	@Test
	void deve_manter_a_versao_do_inicio_quando_a_questao_ganha_versao_nova_e_dar_a_nova_a_quem_comeca_depois() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String prova = provaPublicadaCom(subtopico, 2);
		String id = iniciarId(aluno, prova);
		Response antes = ler(aluno, id);
		String questao = antes.path("questoes[0].questaoId");

		novaVersao(questao).then().statusCode(201);
		editarQuestao(questao, corpoDoPut(subtopico, "Enunciado corrigido depois", "\"gabarito\":\"B\"")).then().statusCode(200);
		publicarQuestao(questao).then().statusCode(200);

		Response depois = ler(aluno, id);
		assertThat(semOTempo(depois)).isEqualTo(semOTempo(antes));
		depois.then().body("questoes[0].versao", equalTo(1)).body("questoes[0].enunciado", equalTo("Questão 1"));
		iniciar(novoAluno(), prova).then().statusCode(201).body("questoes[0].questaoId", equalTo(questao))
				.body("questoes[0].versao", equalTo(2)).body("questoes[0].enunciado", equalTo("Enunciado corrigido depois"))
				.body("questoes[1].versao", equalTo(1));
	}

	@Test
	void deve_incluir_a_questao_cujo_subtopico_foi_desativado_depois_da_publicacao() {
		Usuario aluno = novoAluno();
		String subtopico = criarSubtopico();
		String prova = provaPublicadaCom(subtopico, 2);
		requisicao().patch("/api/v1/subtopicos/" + subtopico + "/disable").then().statusCode(200);

		iniciar(aluno, prova).then().statusCode(201).body("questoes", hasSize(2));
	}

	@Test
	void deve_dar_500_com_log_e_nao_gravar_nada_quando_so_por_sql_falta_uma_versao_publicada(CapturedOutput saida) {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(3);
		arquivarNoBanco(prova, 2);

		Response resposta = iniciar(aluno, prova);

		verificarErro(resposta, 500, "Internal Server Error", "ERRO_INTERNO");
		assertThat(resposta.asString()).doesNotContain("Invariante", prova);
		assertThat(saida.getAll()).contains("ERROR").contains("Invariante quebrada: a prova " + prova);
		assertThat(tentativasDe(aluno)).isZero();
	}

	@Test
	void deve_nao_gravar_nada_quando_o_inicio_falha_no_meio() throws Exception {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(2);
		String gatilho = "falha_evento_" + sufixo();
		comoRoot("CREATE TRIGGER " + gatilho + " BEFORE INSERT ON tentativa_evento FOR EACH ROW "
				+ "SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'falha de teste'");
		try {
			iniciar(aluno, prova).then().statusCode(500);
		}
		finally {
			comoRoot("DROP TRIGGER " + gatilho);
		}

		assertThat(tentativasDe(aluno)).isZero();
		iniciarId(aluno, prova);
	}

	// ----- dono -----

	@Test
	void deve_responder_a_outro_aluno_o_mesmo_404_da_tentativa_inexistente_sem_mexer_nela() {
		Usuario dono = novoAluno();
		Usuario outro = novoAluno();
		String id = iniciarId(dono, provaPublicadaCom(1));
		vencer(id);

		Response alheia = ler(outro, id);
		Response inexistente = ler(outro, UUID.randomUUID().toString());

		for (Response resposta : List.of(alheia, inexistente)) {
			verificarErro(resposta, 404, "Not Found", "TENTATIVA_NAO_ENCONTRADA");
			resposta.then().body("mensagem", equalTo("Tentativa não encontrada."));
		}
		assertThat(alheia.jsonPath().getMap("$").keySet()).isEqualTo(inexistente.jsonPath().getMap("$").keySet());
		assertThat(statusDaTentativa(id)).as("quem não é dono não expira").isEqualTo("EM_ANDAMENTO");
		ler(dono, id).then().statusCode(200).body("status", equalTo("EXPIRADA"));
	}

	@Test
	void deve_dar_400_para_id_de_tentativa_malformado() {
		verificarErro(ler(novoAluno(), "abc"), 400, "Bad Request", "PARAMETRO_INVALIDO");
	}

	/** Informativo: não há limite de tempo; serve para ver o custo do início de uma prova do tamanho da ETEC. */
	@Test
	void deve_iniciar_e_ler_uma_prova_de_50_questoes_inteira() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(50);
		long inicio = System.nanoTime();

		Response criada = iniciar(aluno, prova);

		long aoCriar = (System.nanoTime() - inicio) / 1_000_000;
		criada.then().statusCode(201);
		assertThat(criada.jsonPath().getList("questoes.ordem", Integer.class))
				.containsExactlyElementsOf(IntStream.rangeClosed(1, 50).boxed().toList());
		inicio = System.nanoTime();
		ler(aluno, criada.path("id")).then().statusCode(200).body("questoes", hasSize(50));
		System.out.println("TEMPO DE TENTATIVA com 50 questoes (informativo): iniciar " + aoCriar + " ms, ler "
				+ (System.nanoTime() - inicio) / 1_000_000 + " ms");
	}

}
