package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import br.simulado.etec.catalogo.model.Prova;
import br.simulado.etec.tentativas.model.Tentativa;

class RegraDeTempoTest {

	private static final Instant PRAZO = Instant.parse("2026-11-29T15:00:00.000Z");

	private final Tentativa tentativa = new Tentativa(1L, mock(Prova.class), PRAZO.minusSeconds(3600), PRAZO);

	private static RegraDeTempo com(int tolerancia) {
		return new RegraDeTempo(new TentativasProperties(tolerancia));
	}

	/** D196: arredonda para baixo e nunca é negativo; durante a tolerância vale 0 (D16). */
	@ParameterizedTest(name = "faltando {0} ms: {1} s")
	@CsvSource({ "3600000, 3600", "10400, 10", "10999, 10", "1000, 1", "999, 0", "1, 0", "0, 0", "-1, 0", "-3000, 0",
			"-90000, 0" })
	void deve_arredondar_o_tempo_restante_para_baixo_sem_ficar_negativo(long faltam, long segundos) {
		assertThat(com(3).segundosRestantes(tentativa, PRAZO.minusMillis(faltam))).isEqualTo(segundos);
	}

	@Test
	void deve_dar_tempo_restante_nulo_quando_a_tentativa_nao_esta_em_andamento() {
		tentativa.expirar(PRAZO, 0);

		assertThat(com(3).segundosRestantes(tentativa, PRAZO.minusSeconds(10))).isNull();
	}

	@ParameterizedTest(name = "tolerância {0} s, prazoEm+{1} ms: vencida = {2}")
	@CsvSource({ "0, 0, false", "0, 1, true", "3, 3000, false", "3, 3001, true", "30, 30000, false", "30, 30001, true" })
	void deve_vencer_so_depois_do_prazo_mais_a_tolerancia(int tolerancia, long depois, boolean vencida) {
		assertThat(com(tolerancia).vencida(tentativa, PRAZO.plusMillis(depois))).isEqualTo(vencida);
	}

	@ParameterizedTest
	@ValueSource(ints = { -1, 31, 3600 })
	void deve_recusar_na_subida_a_tolerancia_fora_de_0_a_30(int tolerancia) {
		assertThatThrownBy(() -> new TentativasProperties(tolerancia)).isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining("app.tentativas.tolerancia-segundos");
	}

}
