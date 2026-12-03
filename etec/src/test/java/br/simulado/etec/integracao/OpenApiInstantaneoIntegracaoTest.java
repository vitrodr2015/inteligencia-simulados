package br.simulado.etec.integracao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.fail;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import br.simulado.etec.shared.config.RaizDoProjeto;
import tools.jackson.databind.json.JsonMapper;

/**
 * Sprint 4, fatia 0 (D225): o INSTANTÂNEO do contrato. O front gera o cliente TypeScript do OpenAPI que a API publica; para o
 * cliente e a API não se separarem sem ninguém ver, o OpenAPI de verdade fica versionado em {@code etec/docs/openapi.json}, e este
 * teste FALHA se a API gerar algo diferente dele. Toda mudança de API (rota, campo, erro, descrição) atualiza o instantâneo no
 * mesmo PR; o mesmo vale para um upgrade do springdoc que mude a saída.
 *
 * <p>O instantâneo é NORMALIZADO, para só mudar quando o contrato muda: sem {@code servers} (traz a porta do arranque), chaves de
 * objeto em ordem alfabética, listas de {@code tags} em ordem alfabética, JSON indentado, fim de linha LF e uma quebra no final.
 *
 * <p><b>Como atualizar</b> (na pasta {@code etec/}, com o Docker ligado): {@code ./mvnw -Dtest=OpenApiInstantaneoIntegracaoTest
 * -Dopenapi.atualizar=true test} (no Windows, {@code mvnw.cmd}). O teste regrava o arquivo e FALHA de propósito, para essa opção
 * nunca passar em silêncio; revise o diff do arquivo, rode de novo sem a opção e commite junto com a mudança da API.
 */
// A documentação (/v3/api-docs) precisa estar LIGADA aqui. Ela NÃO pode ficar ligada no contexto compartilhado: o
// AutorizacaoIntegracaoTest prova que /v3/api-docs e /swagger-ui são NEGADOS na configuração padrão (como em produção). Por isso
// este teste e o outro teste do OpenAPI (mesma configuração, então o MESMO contexto) usam um segundo contexto, e não o compartilhado.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "springdoc.api-docs.enabled=true")
class OpenApiInstantaneoIntegracaoTest extends AbstractIntegrationTest {

	static final String PROPRIEDADE_DE_ATUALIZACAO = "openapi.atualizar";

	private static final JsonMapper MAPEADOR = JsonMapper.builder().build();

	private static Path instantaneo() {
		return RaizDoProjeto.resolver("docs/openapi.json");
	}

	@Test
	void deve_ser_igual_ao_instantaneo_versionado_quando_a_api_gera_o_openapi() throws IOException {
		String atual = normalizar(requisicaoSemToken().get("/v3/api-docs").then().statusCode(200).extract().asString());

		if (Boolean.getBoolean(PROPRIEDADE_DE_ATUALIZACAO)) {
			Files.writeString(instantaneo(), atual, StandardCharsets.UTF_8);
			fail("O instantâneo " + instantaneo() + " foi REGRAVADO (" + PROPRIEDADE_DE_ATUALIZACAO + "=true). Revise o diff do "
					+ "arquivo, rode o teste de novo SEM a opção e commite o arquivo junto com a mudança da API.");
		}

		assertThat(Files.exists(instantaneo()))
				.as("etec/docs/openapi.json não existe: " + comoAtualizar()).isTrue();
		String versionado = Files.readString(instantaneo(), StandardCharsets.UTF_8).replace("\r\n", "\n");
		assertThat(atual).as(descreverADiferenca(versionado, atual)).isEqualTo(versionado);
	}

	@Test
	void deve_ter_operation_ids_unicos_estaveis_e_sem_sufixo_numerico_quando_a_api_gera_o_openapi() {
		Map<String, Object> paths = requisicaoSemToken().get("/v3/api-docs").then().statusCode(200).extract().jsonPath()
				.getMap("paths");
		List<String> ids = new ArrayList<>();
		paths.values().forEach(rota -> ((Map<?, ?>) rota).values()
				.forEach(operacao -> ids.add(String.valueOf(((Map<?, ?>) operacao).get("operationId")))));

		assertThat(ids).as("toda operação tem operationId").isNotEmpty().doesNotContainNull().doesNotContain("null");
		assertThat(new HashSet<>(ids)).as("operationId único").hasSameSizeAs(ids);
		// o springdoc numera os repetidos (buscar_1, buscar_2) na ordem em que varre os controllers, que muda de máquina para
		// máquina: o nome vem do controller e do método, e o cliente gerado não muda de nome sozinho
		assertThat(ids).as("operationId no formato controller_metodo, sem sufixo numérico do springdoc")
				.allMatch(id -> id.matches("[a-z][A-Za-z0-9]*_[a-z][A-Za-z0-9]*") && !id.matches(".*_\\d+$"));
	}

	@Test
	void deve_normalizar_sem_servers_com_chaves_e_tags_em_ordem_lf_e_quebra_no_final() {
		String entrada = "{\"servers\":[{\"url\":\"http://127.0.0.1:1234\"}],\"tags\":[{\"name\":\"B\"},{\"name\":\"A\"}],"
				+ "\"paths\":{\"/z\":{\"get\":{\"tags\":[\"y\",\"x\"],\"b\":1,\"a\":[3,1,2]}}},\"openapi\":\"3.1.0\"}";

		String saida = normalizar(entrada);

		assertThat(saida).doesNotContain("servers").doesNotContain("127.0.0.1").doesNotContain("\r").endsWith("}\n");
		assertThat(saida.indexOf("\"openapi\"")).as("chaves em ordem alfabética").isLessThan(saida.indexOf("\"paths\""))
				.isLessThan(saida.indexOf("\"tags\""));
		assertThat(saida.indexOf("\"name\" : \"A\"")).as("tags em ordem alfabética").isLessThan(saida.indexOf("\"name\" : \"B\""));
		assertThat(saida.indexOf("\"x\"")).as("tags da operação em ordem alfabética").isLessThan(saida.indexOf("\"y\""));
		assertThat(saida.replaceAll("\\s+", "")).as("a ordem das listas comuns é mantida").contains("\"a\":[3,1,2]");
		assertThat(normalizar(saida)).as("normalizar duas vezes dá o mesmo texto").isEqualTo(saida);
	}

	// ----- normalização -----

	static String normalizar(String json) {
		@SuppressWarnings("unchecked")
		Map<String, Object> documento = (Map<String, Object>) MAPEADOR.readValue(json, Object.class);
		Map<String, Object> semServidores = new TreeMap<>(documento);
		semServidores.remove("servers");
		String texto = MAPEADOR.writerWithDefaultPrettyPrinter().writeValueAsString(ordenar("", semServidores));
		return texto.replace("\r\n", "\n") + "\n";
	}

	@SuppressWarnings("unchecked")
	private static Object ordenar(String chave, Object valor) {
		if (valor instanceof Map<?, ?> mapa) {
			Map<String, Object> ordenado = new TreeMap<>();
			((Map<String, Object>) mapa).forEach((k, v) -> ordenado.put(k, ordenar(k, v)));
			return ordenado;
		}
		if (valor instanceof List<?> lista) {
			List<Object> itens = new ArrayList<>();
			lista.forEach(item -> itens.add(ordenar("", item)));
			if (chave.equals("tags")) {
				// as tags do documento (objetos com name) e as de cada operação (textos) saem em ordem alfabética
				itens.sort(Comparator.comparing(item -> (item instanceof Map<?, ?> m) ? String.valueOf(m.get("name")) : String.valueOf(item)));
			}
			return itens;
		}
		return valor;
	}

	// ----- mensagens -----

	private static String comoAtualizar() {
		return "Se a mudança da API foi de propósito, atualize o instantâneo NO MESMO PR. Na pasta etec/, com o Docker ligado: "
				+ "./mvnw -Dtest=OpenApiInstantaneoIntegracaoTest -D" + PROPRIEDADE_DE_ATUALIZACAO + "=true test (no Windows: "
				+ "mvnw.cmd). O teste regrava etec/docs/openapi.json e falha de propósito; revise o diff, rode de novo sem a opção "
				+ "e commite o arquivo. (O mesmo vale depois de subir a versão do springdoc.)";
	}

	private static String descreverADiferenca(String versionado, String atual) {
		String[] esperado = versionado.split("\n", -1);
		String[] gerado = atual.split("\n", -1);
		int i = 0;
		while (i < esperado.length && i < gerado.length && esperado[i].equals(gerado[i])) {
			i++;
		}
		StringBuilder mensagem = new StringBuilder("O OpenAPI que a API gera NÃO é igual ao instantâneo versionado ")
				.append("(etec/docs/openapi.json). ").append(comoAtualizar()).append("\nPrimeira diferença na linha ")
				.append(i + 1).append(" (instantâneo: ").append(esperado.length).append(" linhas; gerado: ").append(gerado.length)
				.append(" linhas):\n");
		for (int k = Math.max(0, i - 1); k < Math.min(Math.max(esperado.length, gerado.length), i + 4); k++) {
			mensagem.append("  instantâneo: ").append(k < esperado.length ? esperado[k] : "(fim)").append("\n  gerado:      ")
					.append(k < gerado.length ? gerado[k] : "(fim)").append('\n');
		}
		return mensagem.toString();
	}

}
