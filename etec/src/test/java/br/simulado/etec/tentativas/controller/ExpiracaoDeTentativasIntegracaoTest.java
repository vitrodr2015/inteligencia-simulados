package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import br.simulado.etec.tentativas.service.ExpiracaoDeTentativas;
import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * O job de expiração contra MySQL real (D88, D212, D213). As datas se deslocam por SQL (Q21); o relógio de verdade é o do
 * contexto, e as fronteiras de milissegundo estão nos testes de unidade, com relógio fixo.
 */
class ExpiracaoDeTentativasIntegracaoTest extends AbstractExpiracaoIntegrationTest {

	/** Uma tentativa de um aluno novo numa prova dada. */
	private String tentativaDe(String prova) {
		return iniciarId(novoAluno(), prova);
	}

	/** Cinco tentativas: no prazo, dentro da tolerância, vencida, já finalizada e já expirada. */
	@Test
	void deve_expirar_so_a_que_passou_do_prazo_mais_a_tolerancia_e_deixar_as_outras_como_estavam() {
		String prova = provaPublicadaCom(3);
		Usuario noPrazo = novoAluno();
		Usuario naTolerancia = novoAluno();
		Usuario vencida = novoAluno();
		Usuario finalizada = novoAluno();
		Usuario expirada = novoAluno();
		String a = iniciarId(noPrazo, prova);
		String b = iniciarId(naTolerancia, prova);
		String c = iniciarId(vencida, prova);
		String d = iniciarId(finalizada, prova);
		String e = iniciarId(expirada, prova);
		responder(vencida, c, questaoDa(c, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
		responder(vencida, c, questaoDa(c, 2), "{\"alternativa\":\"B\"}").then().statusCode(200);
		finalizar(finalizada, d).then().statusCode(200);
		vencer(e);
		ler(expirada, e).then().statusCode(200).body("status", equalTo("EXPIRADA"));
		vencer(c);
		voltarNoTempo(b, 180 * 60 + 1); // passou do prazo há cerca de um segundo; a tolerância é de 3
		Map<String, Object> antesA = linhaDaTentativa(a);
		Map<String, Object> antesB = linhaDaTentativa(b);
		Map<String, Object> antesD = linhaDaTentativa(d);
		Map<String, Object> antesE = linhaDaTentativa(e);

		ExpiracaoDeTentativas.Resumo resumo = job.expirarVencidas();
		// a que está na tolerância ainda aceita resposta: o job não a derrubou
		Response aindaAceita = responder(naTolerancia, b, questaoDa(b, 1), "{\"alternativa\":\"A\"}");

		assertThat(resumo).isEqualTo(new ExpiracaoDeTentativas.Resumo(1, 1, 0, 0));
		Map<String, Object> linhaC = linhaDaTentativa(c);
		assertThat(linhaC.get("status")).isEqualTo("EXPIRADA");
		assertThat(linhaC.get("finalizada_em")).as("o fim é o prazo (D88)").isEqualTo(linhaC.get("prazo_em"));
		assertThat(linhaC.get("nota")).as("a nota das respostas salvas (D6)").isEqualTo(1);
		assertThat(eventosDa(c)).containsExactly("INICIADA", "EXPIRADA");
		assertThat(linhaDaTentativa(a)).isEqualTo(antesA);
		assertThat(linhaDaTentativa(d)).isEqualTo(antesD);
		assertThat(linhaDaTentativa(e)).isEqualTo(antesE);
		assertThat(eventosDa(a)).containsExactly("INICIADA");
		assertThat(eventosDa(d)).containsExactly("INICIADA", "FINALIZADA");
		assertThat(eventosDa(e)).containsExactly("INICIADA", "EXPIRADA");
		assertThat(aindaAceita.statusCode()).as("o job não pode derrubar uma resposta válida: " + aindaAceita.asString())
				.isEqualTo(200);
		assertThat(linhaDaTentativa(b)).as("a tentativa da tolerância não foi tocada").isEqualTo(antesB);
	}

	@Test
	void deve_deixar_a_expirada_pelo_job_igual_a_que_um_pedido_ao_vivo_expira() {
		String prova = provaPublicadaCom(2);
		Usuario peloJob = novoAluno();
		Usuario aoVivo = novoAluno();
		String j = iniciarId(peloJob, prova);
		String v = iniciarId(aoVivo, prova);
		for (String id : List.of(j, v)) {
			Usuario dono = id.equals(j) ? peloJob : aoVivo;
			responder(dono, id, questaoDa(id, 1), "{\"alternativa\":\"A\"}").then().statusCode(200);
			vencer(id);
		}

		job.expirarVencidas();
		ler(aoVivo, v).then().statusCode(200);

		for (String id : List.of(j, v)) {
			Map<String, Object> linha = linhaDaTentativa(id);
			assertThat(linha.get("status")).isEqualTo("EXPIRADA");
			assertThat(linha.get("finalizada_em")).isEqualTo(linha.get("prazo_em"));
			assertThat(linha.get("nota")).isEqualTo(1);
			assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
		}
		// e o resultado da expirada pelo job é consultável, como o da expirada ao vivo
		resultado(peloJob, j).then().statusCode(200).body("nota", equalTo(1)).body("emBranco", equalTo(1));
		finalizar(peloJob, j).then().statusCode(200).body("status", equalTo("EXPIRADA"));
	}

	@Test
	void deve_rodar_de_novo_sem_mudar_nada_nem_gravar_um_segundo_evento() {
		String prova = provaPublicadaCom(1);
		String id = tentativaDe(prova);
		vencer(id);
		job.expirarVencidas();
		Map<String, Object> antes = linhaDaTentativa(id);

		ExpiracaoDeTentativas.Resumo outra = job.expirarVencidas();

		assertThat(outra).isEqualTo(new ExpiracaoDeTentativas.Resumo(0, 0, 0, 0));
		assertThat(linhaDaTentativa(id)).as("nem atualizado_em mudou").isEqualTo(antes);
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	/**
	 * D213: a tentativa que um pedido ao vivo segura é PULADA, sem esperar a trava (o timeout de espera do MySQL é de dezenas de
	 * segundos). Quando a trava é solta, a execução seguinte a expira.
	 */
	@Test
	void deve_pular_sem_esperar_a_tentativa_que_um_pedido_ao_vivo_segura_e_pegar_na_proxima_execucao() throws Exception {
		String prova = provaPublicadaCom(1);
		String id = tentativaDe(prova);
		vencer(id);

		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, id);
			Instant inicio = Instant.now();

			ExpiracaoDeTentativas.Resumo resumo = job.expirarVencidas();

			assertThat(Duration.between(inicio, Instant.now())).as("o job não esperou a trava").isLessThan(Duration.ofSeconds(10));
			assertThat(resumo).isEqualTo(new ExpiracaoDeTentativas.Resumo(1, 0, 1, 0));
			assertThat(statusDaTentativa(id)).isEqualTo("EM_ANDAMENTO");
			outra.rollback();
		}

		assertThat(job.expirarVencidas()).isEqualTo(new ExpiracaoDeTentativas.Resumo(1, 1, 0, 0));
		assertThat(statusDaTentativa(id)).isEqualTo("EXPIRADA");
		assertThat(eventosDa(id)).containsExactly("INICIADA", "EXPIRADA");
	}

	/** O estado se confere de novo SOB a trava: a que outra transação encerrou depois da seleção não é tocada. */
	@Test
	void deve_conferir_de_novo_sob_a_trava_e_nao_tocar_na_que_foi_encerrada_depois_da_selecao() {
		String prova = provaPublicadaCom(1);
		String id = tentativaDe(prova);
		vencer(id);
		long interno = idInternoDaTentativa(id);
		// a seleção já a viu; antes da trava, quem chegou antes a finalizou
		jdbc.update("UPDATE tentativa SET status = 'FINALIZADA', finalizada_em = iniciada_em, nota = 0 WHERE id = ?", interno);
		jdbc.update("INSERT INTO tentativa_evento (tentativa_id, tipo, ocorrido_em, criado_em, atualizado_em) "
				+ "VALUES (?, 'FINALIZADA', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", interno);
		Map<String, Object> antes = linhaDaTentativa(id);

		boolean expirou = job.expirarUma(interno, Instant.now());

		assertThat(expirou).isFalse();
		assertThat(linhaDaTentativa(id)).isEqualTo(antes);
		assertThat(eventosDa(id)).containsExactly("INICIADA", "FINALIZADA");
	}

	@Test
	void deve_nao_expirar_pelo_id_a_tentativa_que_ainda_esta_no_prazo_ou_na_tolerancia() {
		String prova = provaPublicadaCom(1);
		String noPrazo = tentativaDe(prova);
		String naTolerancia = tentativaDe(prova);
		voltarNoTempo(naTolerancia, 180 * 60 + 1);

		assertThat(job.expirarUma(idInternoDaTentativa(noPrazo), Instant.now())).isFalse();
		assertThat(job.expirarUma(idInternoDaTentativa(naTolerancia), Instant.now())).isFalse();

		assertThat(statusDaTentativa(noPrazo)).isEqualTo("EM_ANDAMENTO");
		assertThat(statusDaTentativa(naTolerancia)).isEqualTo("EM_ANDAMENTO");
	}

	/** A falha de UMA tentativa não derruba as outras, e a que falhou continua como estava, para a próxima execução. */
	@Test
	void deve_isolar_a_falha_de_uma_tentativa_e_expirar_as_outras() throws Exception {
		String prova = provaPublicadaCom(1);
		List<String> ids = new ArrayList<>();
		for (int i = 0; i < 3; i++) {
			String id = tentativaDe(prova);
			vencer(id);
			ids.add(id);
		}
		// a PRIMEIRA da fila é a que falha: quem parasse no primeiro erro, ou usasse uma transação só, deixaria as outras
		long primeira = jdbc.queryForObject("SELECT id FROM tentativa WHERE status = 'EM_ANDAMENTO' AND prazo_em < UTC_TIMESTAMP(3) "
				+ "ORDER BY prazo_em, id LIMIT 1", Long.class);
		String gatilho = "falha_expiracao_" + sufixo();
		comoRoot("CREATE TRIGGER " + gatilho + " BEFORE UPDATE ON tentativa FOR EACH ROW BEGIN IF OLD.id = " + primeira
				+ " AND NEW.status = 'EXPIRADA' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'falha de teste'; END IF; END");
		ExpiracaoDeTentativas.Resumo resumo;
		try {
			resumo = job.expirarVencidas();
		}
		finally {
			comoRoot("DROP TRIGGER " + gatilho);
		}

		assertThat(resumo).isEqualTo(new ExpiracaoDeTentativas.Resumo(3, 2, 0, 1));
		long expiradas = ids.stream().filter(id -> statusDaTentativa(id).equals("EXPIRADA")).count();
		assertThat(expiradas).as("as outras duas foram expiradas").isEqualTo(2);
		String quePassou = ids.stream().filter(id -> idInternoDaTentativa(id) == primeira).findFirst().orElseThrow();
		assertThat(statusDaTentativa(quePassou)).as("a que falhou ficou como estava").isEqualTo("EM_ANDAMENTO");
		assertThat(eventosDa(quePassou)).containsExactly("INICIADA");
		// sem o gatilho, a próxima execução a expira
		assertThat(job.expirarVencidas()).isEqualTo(new ExpiracaoDeTentativas.Resumo(1, 1, 0, 0));
		assertThat(statusDaTentativa(quePassou)).isEqualTo("EXPIRADA");
	}

	/** O lote é o máximo por execução, e as mais antigas vão primeiro; o resto fica para a execução seguinte. */
	@Test
	void deve_expirar_no_maximo_o_lote_por_execucao_comecando_pelas_mais_antigas() {
		String prova = provaPublicadaCom(1);
		List<String> ids = new ArrayList<>();
		for (int i = 0; i < 5; i++) {
			String id = tentativaDe(prova);
			voltarNoTempo(id, 180 * 60 + 60 + (5 - i) * 60L); // a primeira criada é a mais antiga
			ids.add(id);
		}
		ExpiracaoDeTentativas pequeno = jobComLote(2);

		assertThat(pequeno.expirarVencidas()).isEqualTo(new ExpiracaoDeTentativas.Resumo(2, 2, 0, 0));
		assertThat(ids.stream().filter(id -> statusDaTentativa(id).equals("EXPIRADA"))).containsExactly(ids.get(0), ids.get(1));
		assertThat(pequeno.expirarVencidas()).isEqualTo(new ExpiracaoDeTentativas.Resumo(2, 2, 0, 0));
		assertThat(pequeno.expirarVencidas()).isEqualTo(new ExpiracaoDeTentativas.Resumo(1, 1, 0, 0));
		assertThat(ids).allSatisfy(id -> assertThat(statusDaTentativa(id)).isEqualTo("EXPIRADA"));
	}

	/** O índice que a varredura usa existe e está na ordem (status, prazo_em): D213 não precisa de índice novo. */
	@Test
	void deve_ter_o_indice_status_prazo_que_a_varredura_usa() {
		List<String> colunas = jdbc.queryForList("SELECT COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() "
				+ "AND TABLE_NAME = 'tentativa' AND INDEX_NAME = 'idx_tentativa_status_prazo' ORDER BY SEQ_IN_INDEX", String.class);

		assertThat(colunas).containsExactly("status", "prazo_em");
	}

}
