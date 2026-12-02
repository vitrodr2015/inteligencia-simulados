package br.simulado.etec.shared.security;

import java.util.function.Consumer;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AuthorizeHttpRequestsConfigurer;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsUtils;

import jakarta.servlet.DispatcherType;

import br.simulado.etec.shared.security.limite.LimiteDeOrigemFilter;
import br.simulado.etec.shared.security.limite.LimiteDeTentativas;
import br.simulado.etec.shared.security.limite.OrigemDaRequisicao;
import br.simulado.etec.shared.security.limite.RateLimitProperties;

/**
 * Cadeia de segurança e QUEM PODE O QUÊ, num lugar só (contrato, seções 1 e 2): stateless, CSRF desligado, sem
 * formulário, sem Basic, sem logout do Spring, e NEGAR POR PADRÃO: o que não tem regra aqui é negado ({@code denyAll}),
 * com 401 para o anônimo e 403 para o autenticado, inclusive rota que nem existe (D121). O 404 fica para o recurso
 * inexistente DEPOIS da autorização. Cada recurso novo traz a sua regra e a sua matriz de testes no próprio PR.
 *
 * <p>As regras são por MÉTODO e caminho exatos (nunca {@code /**}), e o HEAD segue o GET: o Spring Security compara o
 * método exato, e o MVC responde HEAD pelo handler do GET. As autoridades vêm só de {@link Authorities}, e o papel vem
 * do banco a cada requisição (D87). GUARDIAN não tem nenhuma permissão na fase 1 (D122).
 *
 * <p>O 401 e o 403 saem em {@code ErrorResponse} pelo {@link SecurityErrorWriter}, inclusive em {@code /actuator/**}
 * e {@code /error} (D120). Os cabeçalhos extras do Spring Security (Cache-Control, X-Content-Type-Options etc.) ficam
 * ligados; o {@code no-store} do signin e do refresh é gravado antes e não é sobrescrito.
 */
@Configuration(proxyBeanMethods = false)
@EnableWebSecurity
public class SecurityConfig {

	/** Rotas públicas de autenticação (todas POST). */
	static final String[] PUBLICAS_POST = { "/api/v1/auth/register", "/api/v1/auth/signin", "/api/v1/auth/refresh",
			"/api/v1/auth/logout" };

	/** Troca de senha do próprio usuário logado (D139): STUDENT e ADMIN; GUARDIAN não (D122). */
	static final String[] TROCA_DE_SENHA = { "/api/v1/me/senha" };

	/** Os três caminhos de saúde do actuator (a liveness e a readiness vêm das probes, D99). */
	static final String[] SAUDE = { "/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness" };

	/** O usuário logado. PATCH e DELETE trazem a regra quando a rota nascer (até lá, negados). */
	static final String[] ME = { "/api/v1/me" };

	/** Leitura do catálogo: STUDENT e ADMIN. */
	static final String[] CATALOGO_LEITURA = { "/api/v1/materias", "/api/v1/materias/{id}", "/api/v1/subtopicos",
			"/api/v1/subtopicos/{id}" };

	/** Escrita do catálogo: só ADMIN. */
	static final String[] CATALOGO_CRIACAO = { "/api/v1/materias", "/api/v1/subtopicos" };

	static final String[] CATALOGO_ITEM = { "/api/v1/materias/{id}", "/api/v1/subtopicos/{id}" };

	static final String[] CATALOGO_ESTADO = { "/api/v1/materias/{id}/disable", "/api/v1/materias/{id}/enable",
			"/api/v1/subtopicos/{id}/disable", "/api/v1/subtopicos/{id}/enable" };

	/**
	 * Provas: a criação é só do ADMIN; a leitura é do STUDENT e do ADMIN (D189, que revoga a D154 só para o STUDENT). O que o
	 * aluno enxerga (só as PUBLICADAS, em DTO próprio) é decidido depois, pelo {@link EscopoDeLeitura}. O GUARDIAN leva 403
	 * (D122). O resto de /admin/** continua negado (D121).
	 */
	static final String[] PROVA_CRIACAO = { "/api/v1/admin/provas" };

	static final String[] PROVA_LEITURA = { "/api/v1/provas", "/api/v1/provas/{id}" };

	/**
	 * Questões (Sprint 2, fatias 2b-i e 2b-ii): cadastro, leitura por id e listagem, só ADMIN. O resto de /admin/** sem regra
	 * continua negado (D121).
	 */
	static final String[] QUESTAO_CRIACAO = { "/api/v1/admin/provas/{id}/questoes" };

	static final String[] QUESTAO_LEITURA = { "/api/v1/admin/questoes", "/api/v1/admin/questoes/{id}" };

	/** Edição do rascunho (fatia 4, passada 1): prova, questão e gabarito em lote. Só PUT, só ADMIN. */
	static final String[] EDICAO = { "/api/v1/admin/provas/{id}", "/api/v1/admin/questoes/{id}",
			"/api/v1/admin/provas/{id}/gabarito" };

	/** Publicar a prova, com as questões em cascata (fatia 4, passada 2a; D178). Só PATCH, só ADMIN. */
	static final String[] PUBLICAR_PROVA = { "/api/v1/provas/{id}/publish" };

	/** Nova versão de questão (fatia 4, passada 2b; D181): só POST, só ADMIN. */
	static final String[] QUESTAO_NOVA_VERSAO = { "/api/v1/admin/questoes/{id}/versoes" };

	/** Publicação avulsa de questão de prova publicada (D182): só PATCH, só ADMIN. */
	static final String[] QUESTAO_PUBLICACAO = { "/api/v1/admin/questoes/{id}/publish" };

	/** Apagar (fatia 4, passada 3; D184, D185): prova em rascunho, e rascunho de questão. Só DELETE, só ADMIN. */
	static final String[] EXCLUSAO = { "/api/v1/admin/provas/{id}", "/api/v1/admin/questoes/{id}" };

	/** Importação em lote (fatia 3): uma rota, só POST, só ADMIN. */
	static final String[] IMPORTACAO = { "/api/v1/admin/importacoes" };

	/**
	 * Tentativas (Sprint 3, D192): SÓ do STUDENT; o ADMIN e o GUARDIAN levam 403 (seção 2). De quem é a tentativa decide o
	 * service, na consulta. Rota ou método de /tentativas sem regra continua negado (D121).
	 */
	static final String[] TENTATIVA_INICIO = { "/api/v1/tentativas" };

	static final String[] TENTATIVA_LEITURA = { "/api/v1/tentativas/{id}" };

	static final String[] TENTATIVA_RESPOSTA = { "/api/v1/tentativas/{id}/respostas/{questaoId}" };

	static final String[] TENTATIVA_FINALIZAR = { "/api/v1/tentativas/{id}/finalizar" };

	static final String[] TENTATIVA_RESULTADO = { "/api/v1/tentativas/{id}/resultado" };

	/** Documentação OpenAPI: só entra como pública quando está ligada (desenvolvimento e homologação, D34). */
	static final String[] DOCUMENTACAO = { "/v3/api-docs", "/v3/api-docs/**", "/v3/api-docs.yaml", "/swagger-ui.html",
			"/swagger-ui/**" };

	@Bean
	public SecurityFilterChain cadeiaDeSeguranca(HttpSecurity http, AutenticadorDeToken autenticador,
			SecurityErrorWriter escritorDeErros, Environment ambiente, LimiteDeTentativas limite,
			RateLimitProperties limites, OrigemDaRequisicao origens) throws Exception {
		boolean documentacaoLigada = ambiente.getProperty("springdoc.api-docs.enabled", Boolean.class, false)
				|| ambiente.getProperty("springdoc.swagger-ui.enabled", Boolean.class, false);

		http.csrf(csrf -> csrf.disable())
				// CORS: usa o bean corsFilter (origens de app.cors.allowed-origins). Sem isto não há CORS.
				.cors(Customizer.withDefaults())
				.formLogin(formulario -> formulario.disable())
				.httpBasic(basic -> basic.disable())
				.logout(logout -> logout.disable())
				.requestCache(cache -> cache.disable())
				.sessionManagement(sessao -> sessao.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.exceptionHandling(erros -> erros.authenticationEntryPoint(escritorDeErros)
						.accessDeniedHandler(escritorDeErros))
				.addFilterBefore(new JwtTokenFilter(autenticador, escritorDeErros),
						UsernamePasswordAuthenticationFilter.class)
				// Limite por origem de /auth/* (D128): depois do CORS (o 429 leva os mesmos cabeçalhos) e antes do JWT e do corpo.
				.addFilterBefore(new LimiteDeOrigemFilter(limite, limites, origens, escritorDeErros), JwtTokenFilter.class)
				.authorizeHttpRequests(regras -> {
					// Despacho de ERRO (o container repassando um erro real): mantém o status original. Quem pede
					// /error direto é despacho normal e cai no denyAll abaixo.
					regras.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll();
					// Preflight de CORS de verdade (OPTIONS com Origin e Access-Control-Request-Method): não exige autenticação
					// (D100). Um OPTIONS comum, sem esses cabeçalhos, NÃO é liberado e cai no denyAll.
					regras.requestMatchers(request -> CorsUtils.isPreFlightRequest(request)).permitAll();
					// ----- públicas -----
					regras.requestMatchers(HttpMethod.POST, PUBLICAS_POST).permitAll();
					leitura(regras, new String[] { "/api/v1/termos/vigente" }, url -> url.permitAll());
					leitura(regras, SAUDE, url -> url.permitAll());
					if (documentacaoLigada) {
						leitura(regras, DOCUMENTACAO, url -> url.permitAll());
					}
					// ----- STUDENT e ADMIN -----
					leitura(regras, ME, url -> url.hasAnyAuthority(Authorities.ROLE_STUDENT, Authorities.ROLE_ADMIN));
					leitura(regras, CATALOGO_LEITURA,
							url -> url.hasAnyAuthority(Authorities.ROLE_STUDENT, Authorities.ROLE_ADMIN));
					leitura(regras, PROVA_LEITURA,
							url -> url.hasAnyAuthority(Authorities.ROLE_STUDENT, Authorities.ROLE_ADMIN));
					regras.requestMatchers(HttpMethod.POST, TROCA_DE_SENHA)
							.hasAnyAuthority(Authorities.ROLE_STUDENT, Authorities.ROLE_ADMIN);
					// ----- só ADMIN (escrita do catálogo) -----
					regras.requestMatchers(HttpMethod.POST, CATALOGO_CRIACAO).hasAuthority(Authorities.ROLE_ADMIN);
					regras.requestMatchers(HttpMethod.PUT, CATALOGO_ITEM).hasAuthority(Authorities.ROLE_ADMIN);
					regras.requestMatchers(HttpMethod.DELETE, CATALOGO_ITEM).hasAuthority(Authorities.ROLE_ADMIN);
					regras.requestMatchers(HttpMethod.PATCH, CATALOGO_ESTADO).hasAuthority(Authorities.ROLE_ADMIN);
					// ----- só ADMIN (criar prova) -----
					regras.requestMatchers(HttpMethod.POST, PROVA_CRIACAO).hasAuthority(Authorities.ROLE_ADMIN);
					// ----- só ADMIN (questões, fatia 2b-i) -----
					regras.requestMatchers(HttpMethod.POST, QUESTAO_CRIACAO).hasAuthority(Authorities.ROLE_ADMIN);
					leitura(regras, QUESTAO_LEITURA, url -> url.hasAuthority(Authorities.ROLE_ADMIN));
					// ----- só ADMIN (edição do rascunho, fatia 4) -----
					regras.requestMatchers(HttpMethod.PUT, EDICAO).hasAuthority(Authorities.ROLE_ADMIN);
					// ----- só ADMIN (publicar a prova, D178) -----
					regras.requestMatchers(HttpMethod.PATCH, PUBLICAR_PROVA).hasAuthority(Authorities.ROLE_ADMIN);
					// ----- só ADMIN (nova versão e publicação avulsa de questão, D181 e D182) -----
					regras.requestMatchers(HttpMethod.POST, QUESTAO_NOVA_VERSAO).hasAuthority(Authorities.ROLE_ADMIN);
					regras.requestMatchers(HttpMethod.PATCH, QUESTAO_PUBLICACAO).hasAuthority(Authorities.ROLE_ADMIN);
					// ----- só ADMIN (apagar, D184 e D185) -----
					regras.requestMatchers(HttpMethod.DELETE, EXCLUSAO).hasAuthority(Authorities.ROLE_ADMIN);
					// ----- só ADMIN (importação em lote, fatia 3) -----
					regras.requestMatchers(HttpMethod.POST, IMPORTACAO).hasAuthority(Authorities.ROLE_ADMIN);
					// ----- só STUDENT (tentativas, D192) -----
					regras.requestMatchers(HttpMethod.POST, TENTATIVA_INICIO).hasAuthority(Authorities.ROLE_STUDENT);
					leitura(regras, TENTATIVA_INICIO, url -> url.hasAuthority(Authorities.ROLE_STUDENT));
					leitura(regras, TENTATIVA_LEITURA, url -> url.hasAuthority(Authorities.ROLE_STUDENT));
					regras.requestMatchers(HttpMethod.PUT, TENTATIVA_RESPOSTA).hasAuthority(Authorities.ROLE_STUDENT);
					regras.requestMatchers(HttpMethod.POST, TENTATIVA_FINALIZAR).hasAuthority(Authorities.ROLE_STUDENT);
					leitura(regras, TENTATIVA_RESULTADO, url -> url.hasAuthority(Authorities.ROLE_STUDENT));
					// D113: o resto de /actuator e /error = 401 para anônimo e 403 para autenticado, nunca 404.
					regras.requestMatchers("/actuator/**", "/actuator", "/error", "/error/**").denyAll();
					// D121: o que não tem regra é NEGADO (401 anônimo, 403 autenticado), inclusive rota inexistente.
					regras.anyRequest().denyAll();
				});
		return http.build();
	}

	/** GET e HEAD com a mesma regra: o Spring Security compara o método exato, e o MVC atende HEAD pelo handler do GET. */
	private static void leitura(
			AuthorizeHttpRequestsConfigurer<HttpSecurity>.AuthorizationManagerRequestMatcherRegistry regras,
			String[] caminhos, Consumer<AuthorizeHttpRequestsConfigurer<HttpSecurity>.AuthorizedUrl> regra) {
		regra.accept(regras.requestMatchers(HttpMethod.GET, caminhos));
		regra.accept(regras.requestMatchers(HttpMethod.HEAD, caminhos));
	}

	/**
	 * Não existe login por usuário e senha do Spring (o signin é nosso). Declarar este serviço, que nunca encontra
	 * ninguém, impede o Spring Boot de criar o usuário "user" com uma senha gerada e IMPRESSA no log.
	 */
	@Bean
	UserDetailsService semUsuariosDoSpring() {
		return nome -> {
			throw new UsernameNotFoundException("Não há login por UserDetailsService.");
		};
	}

}
