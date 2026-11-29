package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;

import br.simulado.etec.catalogo.controller.AbstractPublicacaoIntegrationTest;
import br.simulado.etec.usuarios.model.Papel;
import br.simulado.etec.usuarios.model.Usuario;
import io.restassured.response.Response;

/**
 * Ajudantes da tentativa contra MySQL real (mesmo contexto do Spring da base). Tudo o que o teste cria por aqui (alunos, matérias,
 * subtópicos, provas, questões e tentativas) é apagado no fim.
 */
abstract class AbstractTentativaIntegrationTest extends AbstractPublicacaoIntegrationTest {

	protected static final String TENTATIVAS = "/api/v1/tentativas";

	private final List<String> provas = new ArrayList<>();

	private final List<String> subtopicos = new ArrayList<>();

	private final List<Usuario> alunos = new ArrayList<>();

	/** Roda antes da limpeza das superclasses: a tentativa referencia a prova, a versão e o usuário. */
	@AfterEach
	void apagarAsTentativasEOQueElasUsaram() {
		for (String prova : provas) {
			for (Long id : jdbc.queryForList("SELECT id FROM prova WHERE public_id = UUID_TO_BIN(?)", Long.class, prova)) {
				jdbc.update("DELETE e FROM tentativa_evento e JOIN tentativa t ON t.id = e.tentativa_id WHERE t.prova_id = ?", id);
				jdbc.update("DELETE r FROM resposta r JOIN tentativa_questao q ON q.id = r.tentativa_questao_id "
						+ "JOIN tentativa t ON t.id = q.tentativa_id WHERE t.prova_id = ?", id);
				jdbc.update("DELETE q FROM tentativa_questao q JOIN tentativa t ON t.id = q.tentativa_id WHERE t.prova_id = ?", id);
				jdbc.update("DELETE FROM tentativa WHERE prova_id = ?", id);
				jdbc.update("DELETE a FROM alternativa a JOIN questao_versao v ON v.id = a.questao_versao_id "
						+ "JOIN questao q ON q.id = v.questao_id WHERE q.prova_id = ?", id);
				jdbc.update("DELETE v FROM questao_versao v JOIN questao q ON q.id = v.questao_id WHERE q.prova_id = ?", id);
				jdbc.update("DELETE FROM questao WHERE prova_id = ?", id);
				jdbc.update("DELETE FROM prova WHERE id = ?", id);
			}
		}
		for (String subtopico : subtopicos) {
			List<Long> materia = jdbc.queryForList("SELECT materia_id FROM subtopico WHERE public_id = UUID_TO_BIN(?)", Long.class,
					subtopico);
			jdbc.update("DELETE FROM subtopico WHERE public_id = UUID_TO_BIN(?)", subtopico);
			materia.forEach(id -> jdbc.update("DELETE FROM materia WHERE id = ?", id));
		}
		alunos.forEach(aluno -> jdbc.update("DELETE FROM usuario WHERE id = ?", aluno.getId()));
		provas.clear();
		subtopicos.clear();
		alunos.clear();
	}

	@Override
	protected String novaProva(int quantidade) {
		String prova = super.novaProva(quantidade);
		provas.add(prova);
		return prova;
	}

	@Override
	protected String criarSubtopico() {
		String subtopico = super.criarSubtopico();
		subtopicos.add(subtopico);
		return subtopico;
	}

	/** Um aluno novo, só deste teste. */
	protected Usuario novoAluno() {
		Usuario aluno = criarUsuarioNoBanco(Papel.STUDENT);
		alunos.add(aluno);
		return aluno;
	}

	/** Uma prova publicada PELA API com as questões de 1 a n (gabarito A, 180 minutos), no subtópico dado. */
	protected String provaPublicadaCom(String subtopico, int quantidade) {
		String prova = novaProva(quantidade);
		importarProntas(prova, subtopico, 1, quantidade);
		publicar(prova).then().statusCode(200);
		return prova;
	}

	protected String provaPublicadaCom(int quantidade) {
		return provaPublicadaCom(criarSubtopico(), quantidade);
	}

	protected Response iniciar(Usuario aluno, String prova) {
		return requisicaoCom(tokenDeAcesso(aluno)).body("{\"provaId\":\"" + prova + "\"}").post(TENTATIVAS);
	}

	protected String iniciarId(Usuario aluno, String prova) {
		return iniciar(aluno, prova).then().statusCode(201).extract().path("id");
	}

	protected Response ler(Usuario aluno, String tentativa) {
		return requisicaoCom(tokenDeAcesso(aluno)).get(TENTATIVAS + "/" + tentativa);
	}

	// ----- banco direto -----

	protected long idInternoDaTentativa(String tentativa) {
		return jdbc.queryForObject("SELECT id FROM tentativa WHERE public_id = UUID_TO_BIN(?)", Long.class, tentativa);
	}

	/**
	 * Volta o início e o prazo da tentativa, juntos, em tantos segundos (Q21). A conta parte do que está gravado, que veio do
	 * relógio da aplicação, e não do relógio do banco.
	 */
	protected void voltarNoTempo(String tentativa, long segundos) {
		assertThat(jdbc.update("UPDATE tentativa SET iniciada_em = TIMESTAMPADD(SECOND, ?, iniciada_em), "
				+ "prazo_em = TIMESTAMPADD(SECOND, ?, prazo_em) WHERE public_id = UUID_TO_BIN(?)", -segundos, -segundos, tentativa))
				.isEqualTo(1);
	}

	/** Deixa a tentativa vencida há cerca de um minuto (a duração das provas daqui é de 180 minutos). */
	protected void vencer(String tentativa) {
		voltarNoTempo(tentativa, 180 * 60 + 60);
	}

	protected Map<String, Object> linhaDaTentativa(String tentativa) {
		return jdbc.queryForMap("SELECT status, iniciada_em, prazo_em, finalizada_em, nota, atualizado_em FROM tentativa "
				+ "WHERE public_id = UUID_TO_BIN(?)", tentativa);
	}

	protected String statusDaTentativa(String tentativa) {
		return (String) linhaDaTentativa(tentativa).get("status");
	}

	protected List<String> eventosDa(String tentativa) {
		return jdbc.queryForList("SELECT tipo FROM tentativa_evento WHERE tentativa_id = ? ORDER BY id", String.class,
				idInternoDaTentativa(tentativa));
	}

	protected int tentativasDe(Usuario aluno) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM tentativa WHERE usuario_id = ?", Integer.class, aluno.getId());
	}

	protected int abertasDe(Usuario aluno) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM tentativa WHERE usuario_id = ? AND status = 'EM_ANDAMENTO'",
				Integer.class, aluno.getId());
	}

}
