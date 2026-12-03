package br.simulado.etec.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * A janela de reaproveitamento do refresh ({@code app.sessoes.janela-de-reaproveitamento}, Q2): padrão de 30 s, {@code PT0S}
 * desliga, teto de 2 minutos, tudo validado na SUBIDA (provado com o contexto, e não só com o construtor).
 */
class SessoesPropertiesTest {

	private static ApplicationContextRunner contexto() {
		return new ApplicationContextRunner().withUserConfiguration(SessoesConfig.class);
	}

	@Test
	void deve_ter_o_padrao_de_30_segundos_quando_a_propriedade_nao_e_informada() {
		contexto().run(ctx -> {
			assertThat(ctx).hasNotFailed();
			assertThat(ctx.getBean(SessoesProperties.class).janelaDeReaproveitamento()).isEqualTo(Duration.ofSeconds(30));
			assertThat(ctx.getBean(SessoesProperties.class).ligada()).isTrue();
		});
	}

	@ParameterizedTest
	@ValueSource(strings = { "PT0S", "PT1S", "PT30S", "PT59S", "PT1M", "PT2M", "PT120S" })
	void deve_aceitar_ate_o_teto_de_2_minutos(String valor) {
		contexto().withPropertyValues("app.sessoes.janela-de-reaproveitamento=" + valor).run(ctx -> {
			assertThat(ctx).hasNotFailed();
			assertThat(ctx.getBean(SessoesProperties.class).janelaDeReaproveitamento()).isEqualTo(Duration.parse(valor));
		});
	}

	@Test
	void deve_desligar_a_janela_com_pt0s() {
		contexto().withPropertyValues("app.sessoes.janela-de-reaproveitamento=PT0S").run(ctx -> {
			assertThat(ctx.getBean(SessoesProperties.class).ligada()).isFalse();
		});
	}

	@ParameterizedTest
	@ValueSource(strings = { "PT2M1S", "PT121S", "PT3M", "PT1H", "P1D", "PT2M0.001S", "-PT1S", "PT-1S", "-PT30S" })
	void deve_falhar_na_subida_com_mensagem_clara_quando_acima_do_teto_ou_negativa(String valor) {
		contexto().withPropertyValues("app.sessoes.janela-de-reaproveitamento=" + valor).run(ctx -> {
			assertThat(ctx).hasFailed();
			Throwable causa = ctx.getStartupFailure();
			while (causa.getCause() != null) {
				causa = causa.getCause();
			}
			assertThat(causa).isInstanceOf(IllegalArgumentException.class)
					.hasMessageContaining("app.sessoes.janela-de-reaproveitamento").hasMessageContaining("PT0S")
					.hasMessageContaining("PT2M");
		});
	}

	@Test
	void deve_falhar_na_subida_quando_o_valor_nao_e_uma_duracao() {
		contexto().withPropertyValues("app.sessoes.janela-de-reaproveitamento=meio-minuto")
				.run(ctx -> assertThat(ctx).hasFailed());
	}

	@Test
	void deve_recusar_no_construtor_nulo_negativa_e_acima_do_teto() {
		assertThatThrownBy(() -> new SessoesProperties(null)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new SessoesProperties(Duration.ofSeconds(-1))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new SessoesProperties(SessoesProperties.JANELA_MAXIMA.plusMillis(1)))
				.isInstanceOf(IllegalArgumentException.class);
		assertThat(new SessoesProperties(SessoesProperties.JANELA_MAXIMA).janelaDeReaproveitamento())
				.isEqualTo(Duration.ofMinutes(2));
	}

}
