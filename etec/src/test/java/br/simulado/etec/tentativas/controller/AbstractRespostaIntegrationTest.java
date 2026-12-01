package br.simulado.etec.tentativas.controller;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import br.simulado.etec.integracao.FilaDeTravas;
import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * Ajudantes da resposta, do finalizar e do resultado contra MySQL real (mesmo contexto do Spring da base). A limpeza é a da base
 * da tentativa.
 */
abstract class AbstractRespostaIntegrationTest extends AbstractTentativaIntegrationTest {

	protected Response responder(Usuario aluno, String tentativa, String questao, String corpo) {
		return requisicaoCom(tokenDeAcesso(aluno))
				.body(corpo).put(TENTATIVAS + "/" + tentativa + "/respostas/" + questao);
	}

	protected Response finalizar(Usuario aluno, String tentativa) {
		return requisicaoCom(tokenDeAcesso(aluno)).post(TENTATIVAS + "/" + tentativa + "/finalizar");
	}

	protected Response resultado(Usuario aluno, String tentativa) {
		return requisicaoCom(tokenDeAcesso(aluno)).get(TENTATIVAS + "/" + tentativa + "/resultado");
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

	/** Quantas respostas salvas da tentativa estão marcadas como acerto (o acerto gravado ao salvar, Q15). */
	protected int acertosGravadosDa(String tentativa) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM resposta r JOIN tentativa_questao tq "
				+ "ON tq.id = r.tentativa_questao_id WHERE tq.tentativa_id = ? AND r.acertou", Integer.class,
				idInternoDaTentativa(tentativa));
	}

	/** TODAS as colunas da resposta dessa ordem, mais o número da versão a que ela está presa. */
	protected Map<String, Object> linhaDaResposta(String tentativa, int ordem) {
		return jdbc.queryForMap("SELECT r.*, v.versao FROM resposta r JOIN tentativa_questao tq ON tq.id = r.tentativa_questao_id "
				+ "JOIN questao_versao v ON v.id = tq.questao_versao_id WHERE tq.tentativa_id = ? AND tq.ordem = ?",
				idInternoDaTentativa(tentativa), ordem);
	}

	/**
	 * Um instante da tentativa, lido do banco já em UTC (as colunas são DATETIME(3) em UTC): não depende do fuso da JVM. A coluna é
	 * um literal do teste.
	 */
	protected Instant instanteDa(String coluna, String tentativa) {
		return Instant.parse(jdbc.queryForObject("SELECT DATE_FORMAT(" + coluna + ", '%Y-%m-%dT%H:%i:%s.%fZ') FROM tentativa "
				+ "WHERE public_id = UUID_TO_BIN(?)", String.class, tentativa));
	}

	/** Grava a explicação na versão que está no snapshot dessa ordem (o catálogo de teste importa sem explicação). */
	protected void definirExplicacao(String tentativa, int ordem, String texto) {
		jdbc.update("UPDATE questao_versao v JOIN tentativa_questao tq ON tq.questao_versao_id = v.id SET v.explicacao = ? "
				+ "WHERE tq.tentativa_id = ? AND tq.ordem = ?", texto, idInternoDaTentativa(tentativa), ordem);
	}

	// ----- concorrência: outra conexão segura a linha da tentativa para o pedido parar na fila (lida ao vivo) -----

	protected void travarTentativa(Connection conexao, String tentativa) throws SQLException {
		executar(conexao, "SELECT id FROM tentativa WHERE id = " + idInternoDaTentativa(tentativa) + " FOR UPDATE");
	}

	/** O que a outra transação faz enquanto o pedido espera a trava da tentativa. */
	protected interface Mudanca {
		void em(Connection outra) throws SQLException, InterruptedException;
	}

	/**
	 * A outra transação trava a tentativa, o pedido chega e fica na fila, a outra faz a mudança e confirma, e só então o pedido
	 * segue. Devolve a resposta dele.
	 */
	protected Response comATentativaTravada(String tentativa, Callable<Response> pedido, Mudanca mudanca) throws Exception {
		ExecutorService pool = Executors.newSingleThreadExecutor();
		try (Connection outra = outraTransacao()) {
			travarTentativa(outra, tentativa);
			Future<Response> resposta = pool.submit(pedido);
			FilaDeTravas.esperar(MYSQL, 1);
			mudanca.em(outra);
			outra.commit();
			return resposta.get(60, TimeUnit.SECONDS);
		}
		finally {
			pool.shutdownNow();
		}
	}

}
