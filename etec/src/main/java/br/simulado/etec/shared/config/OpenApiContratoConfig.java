package br.simulado.etec.shared.config;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.IntegerSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.responses.ApiResponses;

/**
 * O que o OpenAPI diz de OBRIGATÓRIO, de ERRO e de NOME, para o cliente gerado do front (Sprint 4, fatia 0; D223 a D225).
 * Personalizadores globais, sem tocar em nenhum comportamento da API:
 *
 * <ol>
 * <li><b>{@code required} das respostas.</b> A API devolve toda propriedade de um DTO de saída, inclusive com {@code null} (D73,
 * {@code @JsonInclude(ALWAYS)}); por isso, em todo esquema alcançado por uma resposta, toda propriedade é obrigatória, e o
 * {@code null} é declarado por campo com {@code @Schema(nullable = true)}. As exceções (campo que PODE faltar) estão em
 * {@link #OPCIONAIS}. Quem prova que isso é verdade é o {@code OpenApiRespostasReaisIntegracaoTest}, que confronta o JSON real.
 * O {@code ProvaDeLeitura} (a leitura devolve {@code ProvaResponse} ao ADMIN e {@code ProvaDoAlunoResponse} ao aluno) vira um
 * {@code oneOf}, em vez de um esquema vazio.</li>
 * <li><b>Erros.</b> 401 e 403 (cadeia de segurança) em toda rota autenticada; 429 nas rotas com limite de tentativas; 503
 * {@code RECURSO_OCUPADO} com {@code Retry-After} em toda rota que usa o banco (D176: "vale para qualquer rota"); todos com o
 * {@code ErrorResponse}. Um status que a anotação da rota já documenta (400, 404, 409 e os do contrato) é mantido como está.</li>
 * <li><b>{@code operationId} estável (D225).</b> O springdoc numera os métodos de mesmo nome ({@code buscar_1}, {@code buscar_2}) na
 * ordem em que varre os controllers, e essa ordem muda de máquina para máquina: o instantâneo do contrato e o cliente gerado
 * mudariam de nome sozinhos. O id passa a ser {@code controller_metodo}, por exemplo {@code tentativa_responder}.</li>
 * </ol>
 */
@Configuration(proxyBeanMethods = false)
public class OpenApiContratoConfig {

	/** Campos que podem FALTAR no JSON (não saem quando nulos), por esquema. Todo o resto das respostas sai sempre. */
	static final Map<String, Set<String>> OPCIONAIS = Map.of("ErrorResponse", Set.of("campos", "detalhes"));

	/** Rotas com limite de tentativas (429): o contrato, seção 1, "Limite de abuso", e a troca de senha (D139). */
	static final Set<String> ROTAS_COM_429 = Set.of("POST /api/v1/auth/register", "POST /api/v1/auth/signin",
			"POST /api/v1/auth/refresh", "POST /api/v1/auth/logout", "POST /api/v1/me/senha");

	/** A única rota que não usa o banco: os termos vêm da configuração. */
	static final Set<String> ROTAS_SEM_BANCO = Set.of("GET /api/v1/termos/vigente");

	static final String ERROR_RESPONSE = "ErrorResponse";

	private static final String PREFIXO_REF = "#/components/schemas/";

	@Bean
	public OpenApiCustomizer respostasObrigatorias() {
		return OpenApiContratoConfig::marcarRespostasComoObrigatorias;
	}

	@Bean
	public OpenApiCustomizer errosDocumentados() {
		return OpenApiContratoConfig::documentarErros;
	}

	@Bean
	public OperationCustomizer operationIdsEstaveis() {
		return (operacao, metodo) -> {
			String controller = metodo.getBeanType().getSimpleName().replaceFirst("Controller$", "");
			operacao.setOperationId(Character.toLowerCase(controller.charAt(0)) + controller.substring(1) + "_"
					+ metodo.getMethod().getName());
			return operacao;
		};
	}

	// ----- required das respostas -----

	static void marcarRespostasComoObrigatorias(OpenAPI openApi) {
		if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) {
			return;
		}
		Map<String, Schema> esquemas = openApi.getComponents().getSchemas();
		Schema<?> leitura = esquemas.get("ProvaDeLeitura");
		if (leitura != null && esquemas.containsKey("ProvaResponse") && esquemas.containsKey("ProvaDoAlunoResponse")) {
			leitura.setOneOf(List.of(referencia("ProvaResponse"), referencia("ProvaDoAlunoResponse")));
		}
		for (String nome : esquemasAlcancadosPorRespostas(openApi)) {
			Schema<?> esquema = esquemas.get(nome);
			if (esquema == null || esquema.getProperties() == null) {
				continue;
			}
			Set<String> opcionais = OPCIONAIS.getOrDefault(nome, Set.of());
			List<String> obrigatorias = new ArrayList<>(new TreeSet<>(esquema.getProperties().keySet()));
			obrigatorias.removeAll(opcionais);
			esquema.setRequired(obrigatorias);
		}
	}

	private static Set<String> esquemasAlcancadosPorRespostas(OpenAPI openApi) {
		Map<String, Schema> esquemas = openApi.getComponents().getSchemas();
		Set<String> alcancados = new TreeSet<>();
		Deque<String> fila = new ArrayDeque<>();
		if (openApi.getPaths() != null) {
			openApi.getPaths().values().forEach(rota -> rota.readOperations().forEach(operacao -> {
				if (operacao.getResponses() == null) {
					return;
				}
				for (ApiResponse resposta : operacao.getResponses().values()) {
					if (resposta.getContent() == null) {
						continue;
					}
					for (MediaType tipo : resposta.getContent().values()) {
						colher(tipo.getSchema(), alcancados, fila);
					}
				}
			}));
		}
		while (!fila.isEmpty()) {
			Schema<?> esquema = esquemas.get(fila.poll());
			if (esquema == null) {
				continue;
			}
			if (esquema.getProperties() != null) {
				for (Schema<?> propriedade : (java.util.Collection<Schema<?>>) (java.util.Collection<?>) esquema.getProperties().values()) {
					colher(propriedade, alcancados, fila);
				}
			}
			if (esquema.getOneOf() != null) {
				for (Schema<?> alternativa : ((List<Schema<?>>) (List<?>) esquema.getOneOf())) {
					colher(alternativa, alcancados, fila);
				}
			}
		}
		return alcancados;
	}

	private static void colher(Schema<?> esquema, Set<String> alcancados, Deque<String> fila) {
		if (esquema == null) {
			return;
		}
		if (esquema.get$ref() != null) {
			String nome = esquema.get$ref().substring(esquema.get$ref().lastIndexOf('/') + 1);
			if (alcancados.add(nome)) {
				fila.add(nome);
			}
		}
		colher(esquema.getItems(), alcancados, fila);
		if (esquema.getOneOf() != null) {
			for (Schema<?> alternativa : ((List<Schema<?>>) (List<?>) esquema.getOneOf())) {
				colher(alternativa, alcancados, fila);
			}
		}
	}

	private static Schema<?> referencia(String nome) {
		Schema<?> referencia = new Schema<>();
		referencia.set$ref(PREFIXO_REF + nome);
		return referencia;
	}

	// ----- erros documentados -----

	static void documentarErros(OpenAPI openApi) {
		if (openApi.getPaths() == null) {
			return;
		}
		openApi.getPaths().forEach((caminho, rota) -> rota.readOperationsMap().forEach((metodo, operacao) -> {
			String chave = metodo.name() + " " + caminho;
			if (operacao.getResponses() == null) {
				operacao.setResponses(new ApiResponses());
			}
			boolean publica = operacao.getSecurity() != null && operacao.getSecurity().isEmpty();
			if (!publica) {
				acrescentar(operacao, "401", "Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO).",
						false);
				acrescentar(operacao, "403", "Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão.", false);
			}
			if (ROTAS_COM_429.contains(chave)) {
				acrescentar(operacao, "429", "Limite de tentativas excedido (LIMITE_EXCEDIDO). Espere o número de segundos de Retry-After.",
						true);
			}
			if (!ROTAS_SEM_BANCO.contains(chave)) {
				acrescentar(operacao, "503",
						"Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). "
								+ "Repita o pedido depois de Retry-After segundos (5).",
						true);
			}
		}));
	}

	private static void acrescentar(Operation operacao, String status, String descricao, boolean comRetryAfter) {
		if (operacao.getResponses().containsKey(status)) {
			return;
		}
		ApiResponse resposta = new ApiResponse().description(descricao).content(new Content()
				.addMediaType("application/json", new MediaType().schema(referencia(ERROR_RESPONSE))));
		if (comRetryAfter) {
			resposta.addHeaderObject("Retry-After", new Header()
					.description("Segundos até repetir o pedido.").schema(new IntegerSchema()));
		}
		operacao.getResponses().addApiResponse(status, resposta);
	}

}
