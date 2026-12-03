package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;

/**
 * Sprint 4, fatia 0: o OpenAPI que a aplicação publica tem de dizer a verdade sobre o JSON que ela devolve. Este teste faz o
 * que o front vai fazer: percorre os fluxos da API de verdade (HTTP real, MySQL real), pega o JSON de cada resposta e o confronta
 * com o esquema gerado. As regras valem por esquema de RESPOSTA e olham TODAS as amostras do esquema juntas:
 * <ul>
 * <li>toda chave presente em todas as amostras está em {@code required}, e todo {@code required} está presente em todas;</li>
 * <li>nenhuma chave fora das propriedades declaradas;</li>
 * <li>valor {@code null} só onde o tipo declarado aceita {@code null}, e todo campo declarado como anulável foi visto nulo;</li>
 * <li>o tipo do valor é o tipo declarado;</li>
 * <li>todo esquema alcançável por uma resposta foi amostrado (se um esquema novo aparecer sem amostra, o teste cai);</li>
 * <li>todo status que a API devolveu de verdade está documentado na rota, com o {@code ErrorResponse} nos erros.</li>
 * </ul>
 * Sem isso o cliente gerado do OpenAPI ficaria com todo campo opcional. Tudo o que o teste cria é apagado.
 */
// A documentação (/v3/api-docs) precisa estar LIGADA aqui. Ela NÃO pode ficar ligada no contexto compartilhado: o
// AutorizacaoIntegracaoTest prova que /v3/api-docs e /swagger-ui são NEGADOS na configuração padrão (como em produção). Por isso
// este teste e o outro teste do OpenAPI (mesma configuração, então o MESMO contexto) usam um segundo contexto, e não o compartilhado.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "springdoc.api-docs.enabled=true")
class OpenApiRespostasReaisIntegracaoTest extends AbstractTentativaIntegrationTest {

	private record Amostra(String metodo, String caminho, int status, Object corpo, String cacheControl) {
	}

	/** As amostras são colhidas uma vez para a classe (os fluxos custam alguns segundos) e usadas pelos testes. */
	private static List<Amostra> amostrasColhidas;

	private static Map<String, Object> especificacao;

	private final List<Amostra> coleta = new ArrayList<>();

	private final List<String> emailsCriados = new ArrayList<>();

	@AfterEach
	void apagarOsUsuariosCriadosPelaApi() {
		for (String email : emailsCriados) {
			jdbc.update("DELETE r FROM refresh_token r JOIN usuario u ON u.id = r.usuario_id WHERE u.email = ?", email);
			jdbc.update("DELETE FROM usuario WHERE email = ?", email);
		}
		emailsCriados.clear();
	}

	// ======================================================================================================================
	// os testes
	// ======================================================================================================================

	@Test
	void deve_ter_required_e_nulos_iguais_ao_json_real_quando_as_respostas_de_todos_os_fluxos_sao_amostradas() {
		Map<String, Object> spec = especificacao();
		Map<String, List<Map<String, Object>>> porEsquema = agruparPorEsquema(spec, amostrasDocumentadas());

		Set<String> alcancaveis = esquemasAlcancaveisPorRespostas(spec);
		assertThat(alcancaveis).as("esquemas de resposta sem nenhuma amostra (acrescente um fluxo que os produza)")
				.isSubsetOf(porEsquema.keySet());

		List<String> problemas = new ArrayList<>();
		for (String nome : new TreeSet<>(porEsquema.keySet())) {
			problemas.addAll(conferirEsquema(nome, esquema(spec, nome), porEsquema.get(nome)));
		}
		assertThat(problemas).as("o OpenAPI não bate com o JSON real").isEmpty();
	}

	@Test
	void deve_documentar_na_rota_todo_status_que_a_api_devolveu_quando_as_respostas_de_todos_os_fluxos_sao_amostradas() {
		Map<String, Object> spec = especificacao();
		List<String> problemas = new ArrayList<>();
		for (Amostra amostra : amostrasDocumentadas()) {
			String modelo = modeloDoCaminho(spec, amostra.caminho());
			if (modelo == null) {
				problemas.add("rota fora do OpenAPI: " + amostra.metodo() + " " + amostra.caminho());
				continue;
			}
			Map<String, Object> operacao = mapa(mapa(mapa(spec.get("paths")).get(modelo)).get(amostra.metodo().toLowerCase()));
			if (operacao.isEmpty()) {
				problemas.add("método fora do OpenAPI: " + amostra.metodo() + " " + modelo);
				continue;
			}
			Map<String, Object> respostas = mapa(operacao.get("responses"));
			String status = String.valueOf(amostra.status());
			if (!respostas.containsKey(status)) {
				problemas.add(amostra.metodo() + " " + modelo + " devolveu " + status + " e o OpenAPI não documenta");
				continue;
			}
			if (amostra.status() >= 400 && amostra.corpo() != null) {
				assertThat(referenciaDoJson(mapa(respostas.get(status)))).as(amostra.metodo() + " " + modelo + " " + status)
						.isEqualTo("ErrorResponse");
			}
		}
		assertThat(new TreeSet<>(problemas)).as("status devolvidos e não documentados").isEmpty();
	}

	/**
	 * Sprint 4, fatia 0 (D222): NENHUMA resposta da API pode ser guardada por cache (o front é um PWA, e o aparelho pode ser
	 * compartilhado). Hoje o {@code no-store} vem de dois lugares: os cabeçalhos padrão do Spring Security (a forma longa,
	 * {@code no-cache, no-store, max-age=0, must-revalidate}, em toda resposta que passa pela cadeia, inclusive 401, 403, 404 e as
	 * rotas públicas) e o {@code no-store} que o signin, o refresh, a troca de senha e o resultado gravam por conta própria. Este
	 * teste chama TODAS as rotas do OpenAPI com HTTP real (e o HEAD das leituras) e exige o {@code no-store} em cada resposta, de
	 * qualquer status. Se alguém desligar o cabeçalho do Spring Security ou uma rota trocar o Cache-Control, ele cai.
	 */
	@Test
	void deve_mandar_cache_control_com_no_store_em_toda_resposta_de_toda_rota_da_api_quando_todas_as_rotas_sao_chamadas() {
		Map<String, Object> spec = especificacao();
		Set<String> chamadas = new TreeSet<>();
		List<String> semNoStore = new ArrayList<>();
		for (Amostra amostra : amostras()) {
			chamadas.add(amostra.metodo() + " " + modeloDoCaminho(spec, amostra.caminho()));
			if (amostra.cacheControl() == null || !amostra.cacheControl().contains("no-store")) {
				semNoStore.add(amostra.metodo() + " " + amostra.caminho() + " -> " + amostra.status() + " Cache-Control: "
						+ amostra.cacheControl());
			}
		}
		Set<String> operacoes = new TreeSet<>();
		mapa(spec.get("paths")).forEach((caminho, rota) -> mapa(rota).keySet()
				.forEach(metodo -> operacoes.add(metodo.toUpperCase() + " " + caminho)));
		assertThat(operacoes).as("rotas do OpenAPI que nenhum fluxo chamou (acrescente o fluxo)").isSubsetOf(chamadas);
		assertThat(chamadas).as("o HEAD das leituras também foi chamado").contains("HEAD /api/v1/materias/{id}",
				"HEAD /api/v1/tentativas", "HEAD /api/v1/tentativas/{id}", "HEAD /api/v1/termos/vigente");
		assertThat(semNoStore).as("respostas sem Cache-Control: no-store").isEmpty();
	}

	// ======================================================================================================================
	// a conferência
	// ======================================================================================================================

	private List<String> conferirEsquema(String nome, Map<String, Object> esquema, List<Map<String, Object>> amostras) {
		List<String> problemas = new ArrayList<>();
		Map<String, Object> propriedades = mapa(esquema.get("properties"));
		Set<String> obrigatorias = new TreeSet<>(lista(esquema.get("required")).stream().map(String::valueOf).toList());
		Set<String> presentesEmTodas = null;
		Set<String> todasAsChaves = new TreeSet<>();
		Map<String, Boolean> vistoNulo = new TreeMap<>();
		for (Map<String, Object> amostra : amostras) {
			todasAsChaves.addAll(amostra.keySet());
			presentesEmTodas = (presentesEmTodas == null) ? new TreeSet<>(amostra.keySet())
					: new TreeSet<>(intersecao(presentesEmTodas, amostra.keySet()));
			for (Map.Entry<String, Object> campo : amostra.entrySet()) {
				Map<String, Object> declaracao = mapa(propriedades.get(campo.getKey()));
				if (declaracao.isEmpty()) {
					continue;
				}
				if (campo.getValue() == null) {
					vistoNulo.put(campo.getKey(), true);
					if (!aceitaNulo(declaracao)) {
						problemas.add(nome + "." + campo.getKey() + " veio null e o tipo não aceita null");
					}
				}
				else if (!tipoConfere(declaracao, campo.getValue())) {
					problemas.add(nome + "." + campo.getKey() + " veio " + campo.getValue().getClass().getSimpleName()
							+ " e o OpenAPI diz " + declaracao.get("type"));
				}
			}
		}
		for (String chave : todasAsChaves) {
			if (!propriedades.containsKey(chave)) {
				problemas.add(nome + "." + chave + " veio no JSON e não está nas propriedades do esquema");
			}
		}
		Set<String> sempreAi = (presentesEmTodas == null) ? Set.of() : presentesEmTodas;
		for (String chave : sempreAi) {
			if (!obrigatorias.contains(chave)) {
				problemas.add(nome + "." + chave + " apareceu em TODAS as " + amostras.size() + " amostras e não está em required");
			}
		}
		for (String chave : obrigatorias) {
			if (!sempreAi.contains(chave)) {
				problemas.add(nome + "." + chave + " está em required e faltou em alguma das " + amostras.size() + " amostras");
			}
		}
		for (Map.Entry<String, Object> propriedade : propriedades.entrySet()) {
			if (aceitaNulo(mapa(propriedade.getValue())) && !Boolean.TRUE.equals(vistoNulo.get(propriedade.getKey()))) {
				problemas.add(nome + "." + propriedade.getKey() + " é declarado anulável e nenhuma das " + amostras.size()
						+ " amostras veio null (ou o campo não é anulável, ou falta uma amostra)");
			}
		}
		return problemas;
	}

	private static Set<String> intersecao(Set<String> a, Set<String> b) {
		Set<String> resultado = new LinkedHashSet<>(a);
		resultado.retainAll(b);
		return resultado;
	}

	private static boolean aceitaNulo(Map<String, Object> declaracao) {
		Object tipo = declaracao.get("type");
		if (tipo instanceof List<?> tipos) {
			return tipos.contains("null");
		}
		if (declaracao.get("oneOf") instanceof List<?> alternativas) {
			return alternativas.stream().anyMatch(a -> "null".equals(mapa(a).get("type")));
		}
		return "null".equals(tipo) || Boolean.TRUE.equals(declaracao.get("nullable"));
	}

	private static boolean tipoConfere(Map<String, Object> declaracao, Object valor) {
		if (declaracao.containsKey("$ref") || declaracao.containsKey("oneOf") || declaracao.containsKey("allOf")) {
			return true; // a conferência estrutural do esquema referenciado acontece nele
		}
		Object tipo = declaracao.get("type");
		List<String> tipos = (tipo instanceof List<?> l) ? l.stream().map(String::valueOf).toList()
				: (tipo == null ? List.of() : List.of(String.valueOf(tipo)));
		if (tipos.isEmpty()) {
			return true;
		}
		for (String t : tipos) {
			boolean confere = switch (t) {
				case "string" -> valor instanceof String;
				case "integer" -> valor instanceof Integer || valor instanceof Long || valor instanceof java.math.BigInteger;
				case "number" -> valor instanceof Number;
				case "boolean" -> valor instanceof Boolean;
				case "array" -> valor instanceof List;
				case "object" -> valor instanceof Map;
				default -> false;
			};
			if (confere) {
				return true;
			}
		}
		return false;
	}

	// ======================================================================================================================
	// do JSON ao esquema
	// ======================================================================================================================

	private Map<String, List<Map<String, Object>>> agruparPorEsquema(Map<String, Object> spec, List<Amostra> amostras) {
		Map<String, List<Map<String, Object>>> porEsquema = new TreeMap<>();
		for (Amostra amostra : amostras) {
			if (amostra.corpo() == null) {
				continue;
			}
			String modelo = modeloDoCaminho(spec, amostra.caminho());
			assertThat(modelo).as("rota fora do OpenAPI: " + amostra.caminho()).isNotNull();
			String nome;
			if (amostra.status() >= 400) {
				nome = "ErrorResponse";
			}
			else {
				Map<String, Object> operacao = mapa(mapa(mapa(spec.get("paths")).get(modelo)).get(amostra.metodo().toLowerCase()));
				assertThat(operacao).as(amostra.metodo() + " " + modelo).isNotEmpty();
				Map<String, Object> resposta = mapa(mapa(operacao.get("responses")).get(String.valueOf(amostra.status())));
				assertThat(resposta).as(amostra.metodo() + " " + modelo + " " + amostra.status() + " sem documentação").isNotEmpty();
				nome = referenciaDoJson(resposta);
			}
			assertThat(nome).as(amostra.metodo() + " " + modelo + " " + amostra.status() + " sem esquema").isNotNull();
			visitar(spec, nome, amostra.corpo(), porEsquema);
		}
		return porEsquema;
	}

	/** Registra o objeto como amostra do esquema e desce pelas propriedades que apontam para outros esquemas ou listas. */
	private void visitar(Map<String, Object> spec, String nomeDoEsquema, Object valor,
			Map<String, List<Map<String, Object>>> porEsquema) {
		Map<String, Object> esquema = esquema(spec, nomeDoEsquema);
		if (esquema.get("oneOf") instanceof List<?> alternativas && valor instanceof Map<?, ?> objeto) {
			String escolhida = null;
			for (Object alternativa : alternativas) {
				String candidato = nomeDaReferencia(mapa(alternativa));
				if (candidato != null && mapa(esquema(spec, candidato).get("properties")).keySet().containsAll(chaves(objeto))
						&& chaves(objeto).containsAll(mapa(esquema(spec, candidato).get("properties")).keySet())) {
					escolhida = candidato;
				}
			}
			assertThat(escolhida).as("nenhuma alternativa de " + nomeDoEsquema + " casa com as chaves " + chaves(objeto)).isNotNull();
			visitar(spec, escolhida, valor, porEsquema);
			return;
		}
		if (!(valor instanceof Map<?, ?> objeto)) {
			return;
		}
		@SuppressWarnings("unchecked")
		Map<String, Object> amostra = (Map<String, Object>) objeto;
		porEsquema.computeIfAbsent(nomeDoEsquema, k -> new ArrayList<>()).add(amostra);
		Map<String, Object> propriedades = mapa(esquema.get("properties"));
		for (Map.Entry<String, Object> campo : amostra.entrySet()) {
			Map<String, Object> declaracao = mapa(propriedades.get(campo.getKey()));
			if (declaracao.isEmpty() || campo.getValue() == null) {
				continue;
			}
			descer(spec, declaracao, campo.getValue(), porEsquema);
		}
	}

	private void descer(Map<String, Object> spec, Map<String, Object> declaracao, Object valor,
			Map<String, List<Map<String, Object>>> porEsquema) {
		String referencia = nomeDaReferencia(declaracao);
		if (referencia != null) {
			visitar(spec, referencia, valor, porEsquema);
		}
		else if (valor instanceof List<?> itens && declaracao.get("items") != null) {
			for (Object item : itens) {
				descer(spec, mapa(declaracao.get("items")), item, porEsquema);
			}
		}
	}

	private static Set<String> chaves(Map<?, ?> objeto) {
		Set<String> chaves = new TreeSet<>();
		objeto.keySet().forEach(k -> chaves.add(String.valueOf(k)));
		return chaves;
	}

	/** Todo esquema que alguma resposta de alguma rota alcança, direta ou indiretamente (propriedades, itens, oneOf). */
	private Set<String> esquemasAlcancaveisPorRespostas(Map<String, Object> spec) {
		Set<String> alcancados = new TreeSet<>();
		Deque<String> fila = new ArrayDeque<>();
		for (Object rota : mapa(spec.get("paths")).values()) {
			for (Object operacao : mapa(rota).values()) {
				for (Object resposta : mapa(mapa(operacao).get("responses")).values()) {
					String nome = referenciaDoJson(mapa(resposta));
					if (nome != null && alcancados.add(nome)) {
						fila.add(nome);
					}
				}
			}
		}
		while (!fila.isEmpty()) {
			Map<String, Object> esquema = esquema(spec, fila.poll());
			List<Object> filhos = new ArrayList<>();
			filhos.addAll(mapa(esquema.get("properties")).values());
			if (esquema.get("oneOf") instanceof List<?> alternativas) {
				filhos.addAll(alternativas);
			}
			for (Object filho : filhos) {
				colher(mapa(filho), alcancados, fila);
			}
		}
		// um esquema que só é um contêiner de oneOf não tem objeto próprio para amostrar
		alcancados.removeIf(nome -> esquema(spec, nome).get("oneOf") != null);
		return alcancados;
	}

	private static void colher(Map<String, Object> declaracao, Set<String> alcancados, Deque<String> fila) {
		String nome = nomeDaReferencia(declaracao);
		if (nome != null && alcancados.add(nome)) {
			fila.add(nome);
		}
		if (declaracao.get("items") != null) {
			colher(mapa(declaracao.get("items")), alcancados, fila);
		}
	}

	// ======================================================================================================================
	// o documento OpenAPI
	// ======================================================================================================================

	private Map<String, Object> especificacao() {
		if (especificacao == null) {
			especificacao = requisicaoSemToken().get("/v3/api-docs").then().statusCode(200).extract().jsonPath().getMap("$");
		}
		return especificacao;
	}

	private static Map<String, Object> esquema(Map<String, Object> spec, String nome) {
		Map<String, Object> esquema = mapa(mapa(mapa(spec.get("components")).get("schemas")).get(nome));
		assertThat(esquema).as("esquema " + nome).isNotEmpty();
		return esquema;
	}

	private static String nomeDaReferencia(Map<String, Object> declaracao) {
		Object ref = declaracao.get("$ref");
		return (ref == null) ? null : String.valueOf(ref).substring(String.valueOf(ref).lastIndexOf('/') + 1);
	}

	/** O esquema do corpo JSON de uma resposta documentada (ou null, se a resposta não tem corpo). */
	private static String referenciaDoJson(Map<String, Object> resposta) {
		Map<String, Object> conteudo = mapa(resposta.get("content"));
		if (conteudo.isEmpty()) {
			return null;
		}
		return nomeDaReferencia(mapa(mapa(conteudo.values().iterator().next()).get("schema")));
	}

	private static String modeloDoCaminho(Map<String, Object> spec, String caminho) {
		String semConsulta = caminho.contains("?") ? caminho.substring(0, caminho.indexOf('?')) : caminho;
		String melhor = null;
		for (String modelo : mapa(spec.get("paths")).keySet()) {
			String regex = Pattern.quote(modelo).replaceAll("\\{[^}]+}", "\\\\E[^/]+\\\\Q");
			if (semConsulta.matches(regex) && (melhor == null || modelo.length() > melhor.length()
					|| modelo.replaceAll("[^{]", "").length() < melhor.replaceAll("[^{]", "").length())) {
				melhor = modelo;
			}
		}
		return melhor;
	}

	/** O objeto JSON como mapa; ausente ou nulo vira um mapa VAZIO (nunca null), então o resto lê sem se proteger. */
	@SuppressWarnings("unchecked")
	private static Map<String, Object> mapa(Object valor) {
		return (valor == null) ? Map.of() : (Map<String, Object>) valor;
	}

	private static List<Object> lista(Object valor) {
		@SuppressWarnings("unchecked")
		List<Object> lista = (valor == null) ? List.of() : (List<Object>) valor;
		return lista;
	}

	// ======================================================================================================================
	// os fluxos
	// ======================================================================================================================

	/** As amostras de métodos que o OpenAPI documenta (o HEAD segue o GET e não aparece nele). */
	private List<Amostra> amostrasDocumentadas() {
		return amostras().stream().filter(a -> !a.metodo().equals("HEAD")).toList();
	}

	private List<Amostra> amostras() {
		if (amostrasColhidas == null) {
			percorrerOsFluxos();
			amostrasColhidas = List.copyOf(coleta);
		}
		return amostrasColhidas;
	}

	private Response pedir(RequestSpecification como, String metodo, String caminho, String corpo) {
		RequestSpecification pedido = (corpo == null) ? como : como.body(corpo);
		Response resposta = pedido.request(metodo, caminho);
		String texto = resposta.getBody().asString();
		Object json = (texto == null || texto.isBlank()) ? null : resposta.jsonPath().get("$");
		coleta.add(new Amostra(metodo, caminho, resposta.statusCode(), json, resposta.header("Cache-Control")));
		if (metodo.equals("GET") && resposta.statusCode() == 200) {
			// o HEAD segue o GET (D116): a mesma rota, sem corpo, também entra na conferência do Cache-Control
			Response cabeca = como.request("HEAD", caminho);
			coleta.add(new Amostra("HEAD", caminho, cabeca.statusCode(), null, cabeca.header("Cache-Control")));
		}
		return resposta;
	}

	private RequestSpecification comoAdmin() {
		return requisicao();
	}

	private RequestSpecification comoAluno(Usuario aluno) {
		return requisicaoCom(tokenDeAcesso(aluno));
	}

	private void percorrerOsFluxos() {
		fluxoDeMateriaESubtopico();
		fluxoDeProvaEQuestao();
		fluxoDaTentativa();
		fluxoDeAutenticacao();
		fluxoDeErros();
	}

	private void fluxoDeMateriaESubtopico() {
		RequestSpecification adm = comoAdmin();
		String materia = pedir(adm, "POST", "/api/v1/materias",
				"{\"nome\":\"" + nomeUnico("Matéria amostra") + "\",\"descricao\":\"Uma descrição\"}").then().statusCode(201)
				.extract().path("id");
		String semDescricao = pedir(comoAdmin(), "POST", "/api/v1/materias", "{\"nome\":\"" + nomeUnico("Sem descrição") + "\"}")
				.then().statusCode(201).extract().path("id");
		pedir(comoAdmin(), "GET", "/api/v1/materias/" + materia, null).then().statusCode(200);
		pedir(comoAdmin(), "GET", "/api/v1/materias?size=5", null).then().statusCode(200);
		pedir(comoAdmin(), "PUT", "/api/v1/materias/" + materia,
				"{\"nome\":\"" + nomeUnico("Matéria editada") + "\",\"descricao\":\"Outra\"}").then().statusCode(200);
		pedir(comoAdmin(), "PATCH", "/api/v1/materias/" + materia + "/disable", null).then().statusCode(200);
		pedir(comoAdmin(), "PATCH", "/api/v1/materias/" + materia + "/enable", null).then().statusCode(200);

		String subtopico = pedir(comoAdmin(), "POST", "/api/v1/subtopicos",
				"{\"materiaId\":\"" + materia + "\",\"nome\":\"" + nomeUnico("Subtópico amostra") + "\"}").then().statusCode(201)
				.extract().path("id");
		pedir(comoAdmin(), "GET", "/api/v1/subtopicos/" + subtopico, null).then().statusCode(200);
		pedir(comoAdmin(), "GET", "/api/v1/subtopicos?size=5", null).then().statusCode(200);
		pedir(comoAdmin(), "PUT", "/api/v1/subtopicos/" + subtopico,
				"{\"materiaId\":\"" + materia + "\",\"nome\":\"" + nomeUnico("Subtópico editado") + "\"}").then().statusCode(200);
		pedir(comoAdmin(), "PATCH", "/api/v1/subtopicos/" + subtopico + "/disable", null).then().statusCode(200);
		pedir(comoAdmin(), "PATCH", "/api/v1/subtopicos/" + subtopico + "/enable", null).then().statusCode(200);
		pedir(comoAdmin(), "DELETE", "/api/v1/subtopicos/" + subtopico, null).then().statusCode(204);
		pedir(comoAdmin(), "DELETE", "/api/v1/materias/" + materia, null).then().statusCode(204);
		pedir(comoAdmin(), "DELETE", "/api/v1/materias/" + semDescricao, null).then().statusCode(204);
	}

	private void fluxoDeProvaEQuestao() {
		String subtopico = criarSubtopico();
		String prova = novaProva(3);

		// uma prova só com o obrigatório (banca, ano, semestre e fonte nulos) e outra completa
		String minima = pedir(comoAdmin(), "POST", "/api/v1/admin/provas",
				"{\"titulo\":\"" + nomeUnico("Prova mínima") + "\",\"duracaoMinutos\":60,\"quantidadeQuestoes\":1}").then()
				.statusCode(201).extract().path("id");
		pedir(comoAdmin(), "DELETE", "/api/v1/admin/provas/" + minima, null).then().statusCode(204);

		pedir(comoAdmin(), "PUT", "/api/v1/admin/provas/" + prova,
				"{\"titulo\":\"" + nomeUnico("Prova completa") + "\",\"banca\":\"ETEC\",\"ano\":2024,\"semestre\":1,"
						+ "\"duracaoMinutos\":180,\"quantidadeQuestoes\":3,\"fonteUrl\":\"https://exemplo.invalid/prova.pdf\"}")
				.then().statusCode(200);
		pedir(comoAdmin(), "GET", "/api/v1/provas/" + prova, null).then().statusCode(200);

		// questão com texto de apoio, grupo, imagem, dificuldade e explicação preenchidos, e outra sem nada disso
		String q1 = pedir(comoAdmin(), "POST", "/api/v1/admin/provas/" + prova + "/questoes",
				"{\"numero\":1,\"subtopicoId\":\"" + subtopico + "\",\"textoApoio\":\"Texto de apoio\",\"grupoApoio\":1,"
						+ "\"enunciado\":\"Enunciado 1\",\"imagemUrl\":null,\"alternativas\":"
						+ alternativas("um", "dois", "três", "quatro", "cinco")
						+ ",\"gabarito\":\"A\",\"dificuldade\":\"MEDIA\",\"explicacao\":\"Porque sim\"}")
				.then().statusCode(201).extract().path("id");
		pedir(comoAdmin(), "POST", "/api/v1/admin/provas/" + prova + "/questoes",
				"{\"numero\":1,\"subtopicoId\":\"" + subtopico + "\",\"textoApoio\":\"Texto de apoio\",\"grupoApoio\":1,"
						+ "\"enunciado\":\"Enunciado 1\",\"imagemUrl\":null,\"alternativas\":"
						+ alternativas("um", "dois", "três", "quatro", "cinco")
						+ ",\"gabarito\":\"A\",\"dificuldade\":\"MEDIA\",\"explicacao\":\"Porque sim\"}")
				.then().statusCode(200);
		pedir(comoAdmin(), "POST", "/api/v1/admin/provas/" + prova + "/questoes", questaoComGabarito(subtopico, 2, null)).then()
				.statusCode(201);
		pedir(comoAdmin(), "POST", "/api/v1/admin/importacoes",
				lote(prova, List.of(questaoComGabarito(subtopico, 3, "A")))).then().statusCode(200);
		pedir(comoAdmin(), "GET", "/api/v1/admin/questoes/" + q1, null).then().statusCode(200);
		pedir(comoAdmin(), "GET", "/api/v1/admin/questoes/" + q1 + "?versao=1", null).then().statusCode(200);
		pedir(comoAdmin(), "GET", "/api/v1/admin/questoes?provaId=" + prova + "&size=5", null).then().statusCode(200);
		pedir(comoAdmin(), "PUT", "/api/v1/admin/questoes/" + q1, corpoDoPut(subtopico, "Enunciado 1 editado", "\"gabarito\":\"B\""))
				.then().statusCode(200);
		pedir(comoAdmin(), "PUT", "/api/v1/admin/provas/" + prova + "/gabarito",
				"{\"itens\":[" + item(2, "C") + "]}").then().statusCode(200);
		pedir(comoAdmin(), "PATCH", "/api/v1/provas/" + prova + "/publish", null).then().statusCode(200);

		// depois de publicada: nova versão, edição do rascunho e publicação da questão
		pedir(comoAdmin(), "POST", "/api/v1/admin/questoes/" + q1 + "/versoes", null).then().statusCode(201);
		pedir(comoAdmin(), "PUT", "/api/v1/admin/questoes/" + q1, corpoDoPut(subtopico, "Enunciado 1 versão 2", "\"gabarito\":\"C\""))
				.then().statusCode(200);
		pedir(comoAdmin(), "PATCH", "/api/v1/admin/questoes/" + q1 + "/publish", null).then().statusCode(200);
		pedir(comoAdmin(), "GET", "/api/v1/provas?size=5", null).then().statusCode(200);

		// apagar uma questão de rascunho (204)
		String provaDoRascunho = novaProva(1);
		String questaoDoRascunho = cadastrarPronta(provaDoRascunho, subtopico, 1);
		pedir(comoAdmin(), "DELETE", "/api/v1/admin/questoes/" + questaoDoRascunho, null).then().statusCode(204);

		// a leitura do aluno é outro DTO (ProvaDoAlunoResponse)
		Usuario aluno = novoAluno();
		pedir(comoAluno(aluno), "GET", "/api/v1/provas?size=5", null).then().statusCode(200);
		pedir(comoAluno(aluno), "GET", "/api/v1/provas/" + prova, null).then().statusCode(200);
	}

	private void fluxoDaTentativa() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(2);
		// a prova criada só com o obrigatório tem banca, ano, semestre e fonte nulos também na leitura do aluno
		pedir(comoAluno(aluno), "GET", "/api/v1/provas/" + prova, null).then().statusCode(200);

		Response iniciada = pedir(comoAluno(aluno), "POST", "/api/v1/tentativas", "{\"provaId\":\"" + prova + "\"}");
		iniciada.then().statusCode(201);
		String tentativa = iniciada.path("id");
		String q1 = iniciada.path("questoes[0].questaoId");
		String q2 = iniciada.path("questoes[1].questaoId");

		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas/" + tentativa, null).then().statusCode(200);
		pedir(comoAluno(aluno), "PUT", "/api/v1/tentativas/" + tentativa + "/respostas/" + q1,
				"{\"alternativa\":\"A\",\"tempoGastoMs\":1500}").then().statusCode(200);
		pedir(comoAluno(aluno), "PUT", "/api/v1/tentativas/" + tentativa + "/respostas/" + q2, "{\"alternativa\":null}").then()
				.statusCode(200);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas/" + tentativa, null).then().statusCode(200);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas?status=EM_ANDAMENTO", null).then().statusCode(200);
		pedir(comoAluno(aluno), "POST", "/api/v1/tentativas", "{\"provaId\":\"" + prova + "\"}").then().statusCode(409);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas/" + tentativa + "/resultado", null).then().statusCode(409);
		pedir(comoAluno(aluno), "POST", "/api/v1/tentativas/" + tentativa + "/finalizar", null).then().statusCode(200);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas/" + tentativa, null).then().statusCode(200);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas/" + tentativa + "/resultado", null).then().statusCode(200);
		pedir(comoAluno(aluno), "PUT", "/api/v1/tentativas/" + tentativa + "/respostas/" + q1, "{\"alternativa\":\"B\"}").then()
				.statusCode(409);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas", null).then().statusCode(200);

		// outra tentativa, vencida: EXPIRADA pelo próprio GET
		String vencida = iniciarId(aluno, prova);
		vencer(vencida);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas/" + vencida, null).then().statusCode(200);
		pedir(comoAluno(aluno), "POST", "/api/v1/tentativas/" + vencida + "/finalizar", null).then().statusCode(200);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas?size=5", null).then().statusCode(200);
		pedir(comoAluno(aluno), "GET", "/api/v1/tentativas/" + UUID.randomUUID(), null).then().statusCode(404);
		pedir(comoAluno(aluno), "POST", "/api/v1/tentativas", "{\"provaId\":\"" + UUID.randomUUID() + "\"}").then().statusCode(400);
	}

	private void fluxoDeAutenticacao() {
		pedir(requisicaoSemToken(), "GET", "/api/v1/termos/vigente", null).then().statusCode(200);
		String versao = requisicaoSemToken().get("/api/v1/termos/vigente").path("versao");
		String email = "amostra." + sufixo() + "@exemplo.invalid";
		String senha = "S" + UUID.randomUUID().toString().replace("-", "") + "!a1";
		String novaSenha = "N" + UUID.randomUUID().toString().replace("-", "") + "!b2";
		emailsCriados.add(email);
		pedir(requisicaoSemToken(), "POST", "/api/v1/auth/register", "{\"nome\":\"Aluno Amostra\",\"email\":\"" + email
				+ "\",\"senha\":\"" + senha + "\",\"dataNascimento\":\"2008-05-10\",\"aceiteTermosVersao\":\"" + versao + "\"}")
				.then().statusCode(201);
		Response signin = pedir(requisicaoSemToken(), "POST", "/api/v1/auth/signin",
				"{\"email\":\"" + email + "\",\"senha\":\"" + senha + "\"}");
		signin.then().statusCode(200);
		String refresh = signin.path("refreshToken");
		String access = signin.path("accessToken");
		pedir(requisicaoCom(access), "GET", "/api/v1/me", null).then().statusCode(200);
		Response renovado = pedir(requisicaoSemToken(), "POST", "/api/v1/auth/refresh", "{\"refreshToken\":\"" + refresh + "\"}");
		renovado.then().statusCode(200);
		String refresh2 = renovado.path("refreshToken");
		String access2 = renovado.path("accessToken");
		pedir(requisicaoCom(access2), "POST", "/api/v1/me/senha",
				"{\"senhaAtual\":\"" + senha + "\",\"novaSenha\":\"" + novaSenha + "\"}").then().statusCode(204);
		pedir(requisicaoSemToken(), "POST", "/api/v1/auth/logout", "{\"refreshToken\":\"" + refresh2 + "\"}").then()
				.statusCode(204);
	}

	private void fluxoDeErros() {
		// 400 com campos, 400 sem campos (id malformado), 404, 409 com e sem detalhes, 401 e 403 da cadeia de segurança
		pedir(comoAdmin(), "POST", "/api/v1/materias", "{\"nome\":\"\"}").then().statusCode(400);
		pedir(comoAdmin(), "GET", "/api/v1/materias/nao-e-uuid", null).then().statusCode(400);
		pedir(comoAdmin(), "GET", "/api/v1/materias/" + UUID.randomUUID(), null).then().statusCode(404);
		String nome = nomeUnico("Duplicada");
		String id = pedir(comoAdmin(), "POST", "/api/v1/materias", "{\"nome\":\"" + nome + "\"}").then().statusCode(201).extract()
				.path("id");
		pedir(comoAdmin(), "POST", "/api/v1/materias", "{\"nome\":\"" + nome + "\"}").then().statusCode(409);
		pedir(comoAdmin(), "DELETE", "/api/v1/materias/" + id, null).then().statusCode(204);
		pedir(requisicaoSemToken(), "GET", "/api/v1/materias", null).then().statusCode(401);
		pedir(requisicaoComoStudent(), "GET", "/api/v1/admin/questoes", null).then().statusCode(403);
		pedir(requisicaoSemToken(), "POST", "/api/v1/auth/signin", "{\"email\":\"nao.existe@exemplo.invalid\",\"senha\":\"Qualquer-1!\"}")
				.then().statusCode(401);
		pedir(requisicaoSemToken(), "POST", "/api/v1/auth/refresh", "{\"refreshToken\":\"lixo\"}").then().statusCode(401);
		pedir(requisicaoSemToken(), "POST", "/api/v1/auth/register", "{\"nome\":\"\"}").then().statusCode(400);
	}

}
