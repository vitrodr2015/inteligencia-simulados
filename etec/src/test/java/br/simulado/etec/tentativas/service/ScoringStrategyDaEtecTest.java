package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import br.simulado.etec.shared.programa.Programa;

/**
 * A contagem de acertos (D3, D89, D198). Enquanto não existe a tabela de respostas, é AQUI que ela fica provada; o teste de
 * integração com respostas salvas é pendência da fatia que cria a rota de resposta.
 */
class ScoringStrategyDaEtecTest {

	private final ScoringStrategyDaEtec regra = new ScoringStrategyDaEtec();

	private static RespostaAvaliada certa() {
		return new RespostaAvaliada("A", true);
	}

	private static RespostaAvaliada errada() {
		return new RespostaAvaliada("B", false);
	}

	private static RespostaAvaliada emBranco() {
		return new RespostaAvaliada(null, false);
	}

	@Test
	void deve_ser_a_regra_do_programa_etec() {
		assertThat(regra.programa()).isEqualTo(Programa.ETEC);
	}

	@Test
	void deve_dar_a_nota_igual_aos_acertos_sem_descontar_erro_e_sem_contar_branco_como_erro() {
		// 10 questões: 3 certas, 4 erradas, 1 salva em branco e 2 nunca respondidas
		Pontuacao pontuacao = regra.pontuar(
				List.of(certa(), errada(), certa(), errada(), emBranco(), errada(), certa(), errada()), 10);

		assertThat(pontuacao).isEqualTo(new Pontuacao(3, 10, 3, 4, 3));
		assertThat(pontuacao.acertos() + pontuacao.erros() + pontuacao.emBranco()).isEqualTo(pontuacao.total());
	}

	@Test
	void deve_dar_nota_zero_com_tudo_em_branco_quando_nao_ha_resposta_salva() {
		assertThat(regra.pontuar(List.of(), 50)).isEqualTo(new Pontuacao(0, 50, 0, 0, 50));
	}

	@Test
	void deve_dar_a_nota_maxima_quando_acerta_todas() {
		List<RespostaAvaliada> todas = new ArrayList<>();
		for (int i = 0; i < 50; i++) {
			todas.add(certa());
		}

		assertThat(regra.pontuar(todas, 50)).isEqualTo(new Pontuacao(50, 50, 50, 0, 0));
	}

	@Test
	void deve_dar_nota_zero_quando_erra_todas() {
		assertThat(regra.pontuar(List.of(errada(), errada()), 2)).isEqualTo(new Pontuacao(0, 2, 0, 2, 0));
	}

	@Test
	void deve_recusar_mais_respostas_do_que_questoes_e_acerto_em_branco() {
		assertThatThrownBy(() -> regra.pontuar(List.of(certa(), certa()), 1)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> regra.pontuar(List.of(), -1)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new RespostaAvaliada(null, true)).isInstanceOf(IllegalArgumentException.class);
	}

}
