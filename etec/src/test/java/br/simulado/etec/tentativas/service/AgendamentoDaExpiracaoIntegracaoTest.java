package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;
import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ApplicationContext;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

import br.simulado.etec.integracao.AbstractIntegrationTest;

/**
 * A expiração agendada (D88, D214). A prova lê o {@code @Scheduled} do método, sem esperar (como em AUT-25 e LIM-17): o intervalo
 * vem da propriedade, e não de um número escrito no código. No contexto dos testes o agendador fica desligado.
 */
class AgendamentoDaExpiracaoIntegracaoTest extends AbstractIntegrationTest {

	@Autowired
	private ApplicationContext contexto;

	@Test
	void deve_agendar_a_expiracao_com_o_intervalo_da_propriedade_e_nenhuma_outra_forma_de_intervalo() throws NoSuchMethodException {
		Method metodo = ExpiracaoAgendada.class.getMethod("expirar");

		Scheduled[] agendamentos = metodo.getAnnotationsByType(Scheduled.class);

		assertThat(agendamentos).as("um só agendamento").hasSize(1);
		Scheduled agendado = agendamentos[0];
		assertThat(agendado.fixedDelayString()).as("o intervalo é a propriedade, validada na subida")
				.isEqualTo("${app.tentativas.expiracao.intervalo}");
		assertThat(Duration.parse(agendado.initialDelayString())).as("a primeira rodada vem logo, mas não junto da subida")
				.isPositive().isLessThanOrEqualTo(Duration.ofMinutes(5));
		assertThat(agendado.cron()).isEmpty();
		assertThat(agendado.fixedRateString()).isEmpty();
		assertThat(agendado.fixedDelay()).isEqualTo(-1);
		assertThat(agendado.fixedRate()).isEqualTo(-1);
		assertThat(ExpiracaoAgendada.class.isAnnotationPresent(EnableScheduling.class)).isTrue();
	}

	@Test
	void deve_so_existir_com_a_propriedade_ligada_e_ligar_quando_ela_nao_e_dita() {
		ConditionalOnProperty condicao = ExpiracaoAgendada.class.getAnnotation(ConditionalOnProperty.class);

		assertThat(condicao).isNotNull();
		assertThat(condicao.prefix()).isEqualTo("app.tentativas.expiracao");
		assertThat(condicao.name()).containsExactly("ativa");
		assertThat(condicao.havingValue()).isEqualTo("true");
		assertThat(condicao.matchIfMissing()).as("o padrão é ligado, como o da propriedade").isTrue();
	}

	@Test
	void deve_manter_o_agendador_desligado_no_contexto_dos_testes_e_a_varredura_disponivel() {
		assertThat(contexto.getBeanNamesForType(ExpiracaoAgendada.class)).isEmpty();
		assertThat(contexto.getBeanNamesForType(ExpiracaoDeTentativas.class)).hasSize(1);
		assertThat(contexto.getBean(ExpiracaoProperties.class).ativa()).isFalse();
	}

}
