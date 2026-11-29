package br.simulado.etec.tentativas.controller;

import java.util.Map;

import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/** Ajudantes da resposta contra MySQL real (mesmo contexto do Spring da base). A limpeza é a da base da tentativa. */
abstract class AbstractRespostaIntegrationTest extends AbstractTentativaIntegrationTest {

	protected Response responder(Usuario aluno, String tentativa, String questao, String corpo) {
		return requisicaoCom(tokenDeAcesso(aluno)).body(corpo)
				.put(TENTATIVAS + "/" + tentativa + "/respostas/" + questao);
	}

	/** O id público da questão que está nessa ordem do snapshot, lido no banco (não passa pela aplicação). */
	protected String questaoDa(String tentativa, int ordem) {
		return jdbc.queryForObject("SELECT BIN_TO_UUID(q.public_id) FROM tentativa_questao tq "
				+ "JOIN questao_versao v ON v.id = tq.questao_versao_id JOIN questao q ON q.id = v.questao_id "
				+ "WHERE tq.tentativa_id = ? AND tq.ordem = ?", String.class, idInternoDaTentativa(tentativa), ordem);
	}

	protected int respostasDa(String tentativa) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM resposta r JOIN tentativa_questao tq "
				+ "ON tq.id = r.tentativa_questao_id WHERE tq.tentativa_id = ?", Integer.class, idInternoDaTentativa(tentativa));
	}

	/** TODAS as colunas da resposta dessa ordem, mais o número da versão a que ela está presa. */
	protected Map<String, Object> linhaDaResposta(String tentativa, int ordem) {
		return jdbc.queryForMap("SELECT r.*, v.versao FROM resposta r JOIN tentativa_questao tq ON tq.id = r.tentativa_questao_id "
				+ "JOIN questao_versao v ON v.id = tq.questao_versao_id WHERE tq.tentativa_id = ? AND tq.ordem = ?",
				idInternoDaTentativa(tentativa), ordem);
	}

}
