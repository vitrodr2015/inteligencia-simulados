package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import br.simulado.etec.catalogo.model.ProgramaDeProva;
import br.simulado.etec.catalogo.model.Prova;
import br.simulado.etec.shared.programa.Programa;
import br.simulado.etec.tentativas.model.Tentativa;

/**
 * A varredura filtra pelo LIMITE ({@code prazoEm < agora - tolerância}) e os pedidos ao vivo pela regra ({@code agora > prazoEm +
 * tolerância}): são a mesma conta (D212). Aqui os dois dão o mesmo veredito em cada milissegundo da fronteira, para as tolerâncias
 * do começo, do meio e do fim da faixa.
 */
class RegraDeTempoDoJobTest {

	private static final Instant PRAZO = Instant.parse("2026-12-01T15:00:00.000Z");

	private final Prova prova = new Prova(new ProgramaDeProva(Programa.ETEC, "ETEC"), "Prova", null, null, null, 180, 1, null);

	private final Tentativa tentativa = new Tentativa(1L, prova, PRAZO.minusSeconds(180 * 60), PRAZO);

	@ParameterizedTest(name = "tolerância {0} s, agora = prazo {1} ms: vencida = {2}")
	@CsvSource({ "0, -1, false", "0, 0, false", "0, 1, true", "3, 2999, false", "3, 3000, false", "3, 3001, true", "3, 60000, true",
			"30, 29999, false", "30, 30000, false", "30, 30001, true" })
	void deve_dar_o_mesmo_veredito_pelo_limite_da_varredura_e_pela_regra_ao_vivo(int tolerancia, long deslocamentoMs,
			boolean vencida) {
		RegraDeTempo regra = new RegraDeTempo(new TentativasProperties(tolerancia));
		Instant agora = PRAZO.plusMillis(deslocamentoMs);

		assertThat(regra.vencida(tentativa, agora)).as("pela regra").isEqualTo(vencida);
		assertThat(tentativa.getPrazoEm().isBefore(regra.limiteDosPrazosVencidos(agora))).as("pelo limite").isEqualTo(vencida);
	}

	@ParameterizedTest(name = "tolerância {0} s")
	@CsvSource({ "0", "3", "30" })
	void deve_dar_o_limite_igual_a_agora_menos_a_tolerancia(int tolerancia) {
		Instant agora = Instant.parse("2026-12-01T18:30:15.123Z");

		assertThat(new RegraDeTempo(new TentativasProperties(tolerancia)).limiteDosPrazosVencidos(agora))
				.isEqualTo(agora.minusSeconds(tolerancia));
	}

}
