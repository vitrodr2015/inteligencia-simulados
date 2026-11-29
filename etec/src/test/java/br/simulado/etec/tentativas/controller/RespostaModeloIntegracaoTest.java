package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import br.simulado.etec.usuarios.model.Usuario;

/** O que o BANCO garante na V15 (resposta), violado por SQL direto. */
class RespostaModeloIntegracaoTest extends AbstractRespostaIntegrationTest {

	private long linhaDoSnapshot(String tentativa) {
		return jdbc.queryForObject("SELECT id FROM tentativa_questao WHERE tentativa_id = ? AND ordem = 1", Long.class,
				idInternoDaTentativa(tentativa));
	}

	private void inserir(long linha, String alternativa, boolean acertou, Long tempo) {
		jdbc.update("INSERT INTO resposta (tentativa_questao_id, alternativa, acertou, tempo_gasto_ms, respondida_em, criado_em, "
				+ "atualizado_em) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", linha, alternativa,
				acertou, tempo);
	}

	@ParameterizedTest(name = "{0}: {1}")
	@CsvSource(nullValues = "-", value = { "ck_resposta_alternativa, F, false, -", "ck_resposta_alternativa, a, false, -",
			"ck_resposta_em_branco, -, true, -", "ck_resposta_tempo, A, true, -1" })
	void deve_recusar_no_banco_a_resposta_invalida(String restricao, String alternativa, boolean acertou, Long tempo) {
		Usuario aluno = novoAluno();
		long linha = linhaDoSnapshot(iniciarId(aluno, provaPublicadaCom(1)));

		assertThatThrownBy(() -> inserir(linha, alternativa, acertou, tempo)).hasMessageContaining(restricao);
	}

	@Test
	void deve_permitir_uma_resposta_por_questao_do_snapshot_e_proteger_o_que_ela_referencia() {
		Usuario aluno = novoAluno();
		String id = iniciarId(aluno, provaPublicadaCom(1));
		long linha = linhaDoSnapshot(id);
		inserir(linha, null, false, null);

		assertThatThrownBy(() -> inserir(linha, "A", true, 1L)).hasMessageContaining("uk_resposta_tentativa_questao");
		assertThatThrownBy(() -> jdbc.update("DELETE FROM tentativa_questao WHERE id = ?", linha))
				.hasMessageContaining("fk_resposta_tentativa_questao");
		assertThatThrownBy(() -> inserir(-1L, "A", true, 1L)).hasMessageContaining("fk_resposta_tentativa_questao");
		assertThat(respostasDa(id)).isEqualTo(1);
	}

}
