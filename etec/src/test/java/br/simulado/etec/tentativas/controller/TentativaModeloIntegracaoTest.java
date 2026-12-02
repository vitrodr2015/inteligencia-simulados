package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import br.simulado.etec.usuarios.model.Usuario;

/** O que o BANCO garante nas migrations V12 a V14, violado por SQL direto (o H2 não tem coluna gerada nem estes CHECKs). */
class TentativaModeloIntegracaoTest extends AbstractTentativaIntegrationTest {

	private void inserir(Usuario aluno, String prova, String status, String fim, Integer nota, int minutos) {
		jdbc.update("INSERT INTO tentativa (public_id, usuario_id, prova_id, status, iniciada_em, prazo_em, finalizada_em, nota, "
				+ "criado_em, atualizado_em) VALUES (UUID_TO_BIN(UUID()), ?, ?, ?, '2026-01-01 10:00:00.000', "
				+ "TIMESTAMPADD(MINUTE, ?, '2026-01-01 10:00:00.000'), ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", aluno.getId(),
				idInternoDaProva(prova), status, minutos, fim, nota);
	}

	@Test
	void deve_permitir_varias_encerradas_e_uma_so_em_andamento_por_aluno_e_prova() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(1);
		inserir(aluno, prova, "EXPIRADA", "2026-01-01 11:00:00.000", 0, 60);
		inserir(aluno, prova, "EXPIRADA", "2026-01-01 11:00:00.000", 0, 60);
		inserir(aluno, prova, "FINALIZADA", "2026-01-01 10:30:00.000", 1, 60);
		inserir(aluno, prova, "EM_ANDAMENTO", null, null, 60);

		assertThatThrownBy(() -> inserir(aluno, prova, "EM_ANDAMENTO", null, null, 60)).hasMessageContaining("uk_tentativa_aberta");
		assertThat(tentativasDe(aluno)).isEqualTo(4);
	}

	@ParameterizedTest(name = "{0}")
	@CsvSource(nullValues = "-", value = { "ck_tentativa_status, expirada, 2026-01-01 11:00:00.000, 0, 60",
			"ck_tentativa_status, ABANDONADA, 2026-01-01 11:00:00.000, 0, 60", "ck_tentativa_prazo, EM_ANDAMENTO, -, -, 0",
			"ck_tentativa_finalizada_em, EM_ANDAMENTO, 2026-01-01 11:00:00.000, -, 60",
			"ck_tentativa_finalizada_em, EXPIRADA, -, 0, 60", "ck_tentativa_nota_preenchida, EM_ANDAMENTO, -, 0, 60",
			"ck_tentativa_nota_preenchida, EXPIRADA, 2026-01-01 11:00:00.000, -, 60",
			"ck_tentativa_nota, EXPIRADA, 2026-01-01 11:00:00.000, -1, 60" })
	void deve_recusar_no_banco_o_estado_invalido(String restricao, String status, String fim, Integer nota, int minutos) {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(1);

		assertThatThrownBy(() -> inserir(aluno, prova, status, fim, nota, minutos)).hasMessageContaining(restricao);
	}

	@Test
	void deve_proteger_o_snapshot_e_os_eventos_com_unicos_checks_e_chaves_estrangeiras() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(2);
		long tentativa = idInternoDaTentativa(iniciarId(aluno, prova));
		List<Long> versoes = jdbc.queryForList(
				"SELECT questao_versao_id FROM tentativa_questao WHERE tentativa_id = ? ORDER BY ordem", Long.class, tentativa);
		String linha = "INSERT INTO tentativa_questao (tentativa_id, questao_versao_id, ordem, criado_em, atualizado_em) "
				+ "VALUES (?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))";
		String evento = "INSERT INTO tentativa_evento (tentativa_id, tipo, ocorrido_em, criado_em, atualizado_em) "
				+ "VALUES (?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))";

		assertThatThrownBy(() -> jdbc.update(linha, tentativa, versoes.get(0), 3)).hasMessageContaining("uk_tentativa_questao_versao");
		assertThatThrownBy(() -> jdbc.update(linha, tentativa, versoes.get(0), 1)).hasMessageContaining("uk_tentativa_questao_");
		assertThatThrownBy(() -> jdbc.update(linha, tentativa, versoes.get(0), 0)).hasMessageContaining("ck_tentativa_questao_ordem");
		assertThatThrownBy(() -> jdbc.update(linha, tentativa, versoes.get(0), 301))
				.hasMessageContaining("ck_tentativa_questao_ordem");
		assertThatThrownBy(() -> jdbc.update(evento, tentativa, "INICIADA")).hasMessageContaining("uk_tentativa_evento_tipo");
		assertThatThrownBy(() -> jdbc.update(evento, tentativa, "ABANDONADA")).hasMessageContaining("ck_tentativa_evento_tipo");
		// o que a tentativa referencia não se apaga
		assertThatThrownBy(() -> jdbc.update("DELETE FROM tentativa WHERE id = ?", tentativa))
				.hasMessageContaining("fk_tentativa_");
		assertThatThrownBy(() -> jdbc.update("DELETE FROM usuario WHERE id = ?", aluno.getId()))
				.hasMessageContaining("fk_tentativa_usuario");
	}

	/**
	 * D211: o banco deixa UM encerramento por tentativa, em qualquer ordem e cruzamento de tipos; a coluna gerada vale 1 só para
	 * FINALIZADA e EXPIRADA, e INICIADA continua livre.
	 */
	@ParameterizedTest(name = "{0} e depois {1}")
	@CsvSource({ "FINALIZADA, EXPIRADA", "EXPIRADA, FINALIZADA" })
	void deve_recusar_no_banco_um_segundo_encerramento_de_tipo_diferente(String primeiro, String segundo) {
		Usuario aluno = novoAluno();
		long tentativa = idInternoDaTentativa(iniciarId(aluno, provaPublicadaCom(1)));
		String evento = "INSERT INTO tentativa_evento (tentativa_id, tipo, ocorrido_em, criado_em, atualizado_em) "
				+ "VALUES (?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))";

		jdbc.update(evento, tentativa, primeiro);

		assertThatThrownBy(() -> jdbc.update(evento, tentativa, segundo)).hasMessageContaining("uk_tentativa_evento_encerramento");
		assertThatThrownBy(() -> jdbc.update(evento, tentativa, primeiro)).hasMessageContaining("uk_tentativa_evento_");
		assertThat(jdbc.queryForList("SELECT tipo, encerramento FROM tentativa_evento WHERE tentativa_id = ? ORDER BY id", tentativa))
				.extracting(linha -> linha.get("tipo") + ":" + linha.get("encerramento"))
				.containsExactly("INICIADA:null", primeiro + ":1");
	}

	@Test
	void deve_impedir_apagar_a_versao_que_um_snapshot_referencia() {
		Usuario aluno = novoAluno();
		long tentativa = idInternoDaTentativa(iniciarId(aluno, provaPublicadaCom(1)));
		long versao = jdbc.queryForObject("SELECT questao_versao_id FROM tentativa_questao WHERE tentativa_id = ?", Long.class,
				tentativa);
		jdbc.update("DELETE FROM alternativa WHERE questao_versao_id = ?", versao);

		assertThatThrownBy(() -> jdbc.update("DELETE FROM questao_versao WHERE id = ?", versao))
				.hasMessageContaining("fk_tentativa_questao_versao");
	}

}
