package br.simulado.etec.tentativas.mapper;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;

import org.junit.jupiter.api.Test;

import br.simulado.etec.catalogo.model.ProgramaDeProva;
import br.simulado.etec.catalogo.model.Prova;
import br.simulado.etec.shared.programa.Programa;
import br.simulado.etec.tentativas.dto.TentativaResumoResponse;
import br.simulado.etec.tentativas.model.StatusTentativa;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.service.ResumoNoHistorico;

/** O resumo do histórico (Q17, D217): o que sai em cada estado, e o acerto que NÃO sai antes de a tentativa encerrar (D75). */
class TentativaMapperResumoTest {

	private static final Instant INICIO = Instant.parse("2026-12-02T12:00:00.000Z");

	private static final Instant PRAZO = INICIO.plusSeconds(180 * 60);

	private final Prova prova = new Prova(new ProgramaDeProva(Programa.ETEC, "ETEC"), "Prova de teste", null, null, null, 180, 4, null);

	private Tentativa aberta() {
		return new Tentativa(1L, prova, INICIO, PRAZO);
	}

	@Test
	void deve_esconder_fim_nota_e_acertos_da_tentativa_em_andamento_mesmo_com_acertos_gravados() {
		TentativaResumoResponse resumo = TentativaMapper.paraResumo(new ResumoNoHistorico(aberta(), 4, 3));

		assertThat(resumo.status()).isEqualTo(StatusTentativa.EM_ANDAMENTO);
		assertThat(resumo.finalizadaEm()).isNull();
		assertThat(resumo.nota()).isNull();
		assertThat(resumo.acertos()).as("o acerto não sai antes do resultado").isNull();
		assertThat(resumo.total()).isEqualTo(4);
	}

	@Test
	void deve_dar_fim_nota_e_acertos_da_finalizada() {
		Tentativa tentativa = aberta();
		tentativa.finalizar(INICIO.plusSeconds(600), 3);

		TentativaResumoResponse resumo = TentativaMapper.paraResumo(new ResumoNoHistorico(tentativa, 4, 3));

		assertThat(resumo.status()).isEqualTo(StatusTentativa.FINALIZADA);
		assertThat(resumo.finalizadaEm()).isEqualTo(INICIO.plusSeconds(600));
		assertThat(resumo.nota()).isEqualTo(3);
		assertThat(resumo.acertos()).isEqualTo(3);
		assertThat(resumo.total()).isEqualTo(4);
	}

	@Test
	void deve_dar_fim_nota_e_acertos_da_expirada() {
		Tentativa tentativa = aberta();
		tentativa.expirar(PRAZO, 1);

		TentativaResumoResponse resumo = TentativaMapper.paraResumo(new ResumoNoHistorico(tentativa, 4, 1));

		assertThat(resumo.status()).isEqualTo(StatusTentativa.EXPIRADA);
		assertThat(resumo.finalizadaEm()).isEqualTo(PRAZO);
		assertThat(resumo.acertos()).isEqualTo(1);
		assertThat(resumo.nota()).isEqualTo(1);
	}

	@Test
	void deve_copiar_a_identidade_a_prova_e_as_datas_do_servidor() {
		Tentativa tentativa = aberta();

		TentativaResumoResponse resumo = TentativaMapper.paraResumo(new ResumoNoHistorico(tentativa, 4, 0));

		assertThat(resumo.id()).isEqualTo(tentativa.getPublicId());
		assertThat(resumo.provaId()).isEqualTo(prova.getPublicId());
		assertThat(resumo.tituloDaProva()).isEqualTo("Prova de teste");
		assertThat(resumo.iniciadaEm()).isEqualTo(INICIO);
		assertThat(resumo.prazoEm()).isEqualTo(PRAZO);
	}

}
