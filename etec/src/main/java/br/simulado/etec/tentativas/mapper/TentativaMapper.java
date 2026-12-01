package br.simulado.etec.tentativas.mapper;

import br.simulado.etec.catalogo.model.QuestaoVersao;
import br.simulado.etec.tentativas.dto.AlternativaDaTentativaResponse;
import br.simulado.etec.tentativas.dto.QuestaoDaTentativaResponse;
import br.simulado.etec.tentativas.dto.RespostaDaTentativaResponse;
import br.simulado.etec.tentativas.dto.TentativaResponse;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.service.RespostaSalva;
import br.simulado.etec.tentativas.service.TentativaDetalhe;

public final class TentativaMapper {

	private TentativaMapper() {
	}

	/** Copia campo a campo para os DTOs do aluno: o gabarito e a explicação da versão não têm para onde ir. */
	public static TentativaResponse paraResponse(TentativaDetalhe detalhe) {
		Tentativa tentativa = detalhe.tentativa();
		return new TentativaResponse(tentativa.getPublicId(), tentativa.getProva().getPublicId(), tentativa.getStatus(),
				tentativa.getIniciadaEm(), tentativa.getPrazoEm(), detalhe.tempoRestanteSegundos(), tentativa.getFinalizadaEm(),
				tentativa.getNota(), detalhe.questoes().stream().map(TentativaMapper::paraQuestao).toList(),
				detalhe.respostas().stream().map(TentativaMapper::paraResposta).toList());
	}

	/** A resposta salva como o aluno a vê: sem o acerto, que o tipo de entrada nem carrega (D75, D205). */
	public static RespostaDaTentativaResponse paraResposta(RespostaSalva resposta) {
		return new RespostaDaTentativaResponse(resposta.questaoId(), resposta.alternativa(), resposta.tempoGastoMs());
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
