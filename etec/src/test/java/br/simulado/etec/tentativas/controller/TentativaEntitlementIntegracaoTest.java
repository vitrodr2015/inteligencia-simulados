package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.util.ReflectionTestUtils;

import br.simulado.etec.assinatura.model.Decisao;
import br.simulado.etec.assinatura.model.MotivoDaNegacao;
import br.simulado.etec.assinatura.service.EntitlementsService;
import br.simulado.etec.assinatura.service.PoliticaDeEntitlements;
import br.simulado.etec.usuarios.model.Usuario;

/**
 * O entitlement do POST /tentativas com um aluno REAL no MySQL: complementa o teste das rotas premium, que usa um usuário falso. A
 * política é trocada dentro do serviço só durante o pedido, e devolvida no fim: o contexto do Spring é o compartilhado.
 */
class TentativaEntitlementIntegracaoTest extends AbstractTentativaIntegrationTest {

	@Autowired
	private EntitlementsService entitlements;

	@Test
	void deve_dar_403_entitlement_negado_ao_aluno_real_sem_gravar_nada_quando_a_politica_nega() {
		Usuario aluno = novoAluno();
		String prova = provaPublicadaCom(1);
		List<String> consultas = new ArrayList<>();
		PoliticaDeEntitlements nega = (quem, recurso, programa) -> {
			consultas.add(quem.id() + " " + recurso + " " + programa.codigo());
			return Decisao.negada(MotivoDaNegacao.RECURSO_FORA_DA_LISTA);
		};
		Object original = ReflectionTestUtils.getField(entitlements, "politica");
		ReflectionTestUtils.setField(entitlements, "politica", nega);
		try {
			iniciar(aluno, prova).then().statusCode(403).body("codigo", equalTo("ENTITLEMENT_NEGADO"))
					.body("detalhes.recurso", equalTo("INICIAR_TENTATIVA")).body("detalhes.programa", equalTo("ETEC"));
		}
		finally {
			ReflectionTestUtils.setField(entitlements, "politica", original);
		}

		assertThat(consultas).containsExactly(aluno.getPublicId() + " INICIAR_TENTATIVA ETEC");
		assertThat(tentativasDe(aluno)).isZero();
		// com a política de volta, o mesmo aluno inicia
		iniciar(aluno, prova).then().statusCode(201);
	}

}
