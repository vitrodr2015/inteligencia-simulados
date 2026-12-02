package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.context.properties.bind.BindException;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

/** A faixa das propriedades do job, validada na subida (D214): valor fora dela derruba a aplicação com mensagem clara. */
class ExpiracaoPropertiesTest {

	private static Binder com(Map<String, String> propriedades) {
		return new Binder(new MapConfigurationPropertySource(propriedades));
	}

	private static ExpiracaoProperties ligar(Map<String, String> propriedades) {
		return com(propriedades).bind("app.tentativas.expiracao", ExpiracaoProperties.class).get();
	}

	@Test
	void deve_valer_ligado_a_cada_minuto_com_lote_de_200_quando_nada_e_dito() {
		ExpiracaoProperties padrao = com(Map.of("app.tentativas.expiracao.ativa", "true"))
				.bind("app.tentativas.expiracao", ExpiracaoProperties.class).get();

		assertThat(padrao.ativa()).isTrue();
		assertThat(padrao.intervalo()).isEqualTo(Duration.ofMinutes(1));
		assertThat(padrao.lote()).isEqualTo(200);
	}

	@Test
	void deve_ler_os_valores_do_arquivo_em_formato_iso() {
		ExpiracaoProperties lida = ligar(Map.of("app.tentativas.expiracao.ativa", "false",
				"app.tentativas.expiracao.intervalo", "PT30S", "app.tentativas.expiracao.lote", "50"));

		assertThat(lida).isEqualTo(new ExpiracaoProperties(false, Duration.ofSeconds(30), 50));
	}

	@Test
	void deve_aceitar_os_dois_extremos_das_faixas() {
		assertThatCode(() -> new ExpiracaoProperties(true, ExpiracaoProperties.INTERVALO_MINIMO, 1)).doesNotThrowAnyException();
		assertThatCode(() -> new ExpiracaoProperties(true, ExpiracaoProperties.INTERVALO_MAXIMO, ExpiracaoProperties.LOTE_MAXIMO))
				.doesNotThrowAnyException();
	}

	@ParameterizedTest(name = "intervalo {0} é recusado")
	@ValueSource(strings = { "PT0S", "PT9S", "PT9.999S", "PT1H1S", "P1D" })
	void deve_recusar_o_intervalo_fora_de_10_segundos_a_1_hora_com_o_nome_da_propriedade(String intervalo) {
		assertThatThrownBy(() -> ligar(Map.of("app.tentativas.expiracao.intervalo", intervalo))).isInstanceOf(BindException.class)
				.rootCause().hasMessageContaining("app.tentativas.expiracao.intervalo");
	}

	@ParameterizedTest(name = "lote {0} é recusado")
	@ValueSource(strings = { "0", "-1", "1001", "100000" })
	void deve_recusar_o_lote_fora_de_1_a_1000_com_o_nome_da_propriedade(String lote) {
		assertThatThrownBy(() -> ligar(Map.of("app.tentativas.expiracao.lote", lote))).isInstanceOf(BindException.class).rootCause()
				.hasMessageContaining("app.tentativas.expiracao.lote");
	}

	@Test
	void deve_recusar_um_intervalo_nulo() {
		assertThatThrownBy(() -> new ExpiracaoProperties(true, null, 200)).isInstanceOf(IllegalArgumentException.class);
	}

}
