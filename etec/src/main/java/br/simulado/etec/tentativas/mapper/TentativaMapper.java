package br.simulado.etec.tentativas.mapper;

import java.util.List;

import br.simulado.etec.catalogo.model.QuestaoVersao;
import br.simulado.etec.tentativas.dto.AlternativaDaTentativaResponse;
import br.simulado.etec.tentativas.dto.QuestaoDaTentativaResponse;
import br.simulado.etec.tentativas.dto.TentativaResponse;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.service.TentativaDetalhe;

public final class TentativaMapper {

	private TentativaMapper() {
	}

	/** Copia campo a campo para os DTOs do aluno: o gabarito e a explicação da versão não têm para onde ir. */
	public static TentativaResponse paraResponse(TentativaDetalhe detalhe) {
		Tentativa tentativa = detalhe.tentativa();
		return new TentativaResponse(tentativa.getPublicId(), tentativa.getProva().getPublicId(), tentativa.getStatus(),
				tentativa.getIniciadaEm(), tentativa.getPrazoEm(), detalhe.tempoRestanteSegundos(), tentativa.getFinalizadaEm(),
				tentativa.getNota(), detalhe.questoes().stream().map(TentativaMapper::paraQuestao).toList(), List.of());
	}

	private static QuestaoDaTentativaResponse paraQuestao(TentativaDetalhe.QuestaoNaOrdem questao) {
		QuestaoVersao versao = questao.versao();
		return new QuestaoDaTentativaResponse(questao.ordem(), versao.getQuestao().getPublicId(), versao.getVersao(),
				versao.getTextoApoio(), versao.getGrupoApoio(), versao.getEnunciado(), versao.getImagemUrl(),
				versao.getAlternativas().stream()
						.map(alternativa -> new AlternativaDaTentativaResponse(alternativa.getLetra(), alternativa.getTexto()))
						.toList());
	}

}
