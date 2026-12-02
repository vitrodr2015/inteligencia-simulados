package br.simulado.etec.tentativas.mapper;

import br.simulado.etec.catalogo.model.QuestaoVersao;
import br.simulado.etec.tentativas.dto.AlternativaDaTentativaResponse;
import br.simulado.etec.tentativas.dto.ItemDoResultadoResponse;
import br.simulado.etec.tentativas.dto.ResultadoResponse;
import br.simulado.etec.tentativas.dto.TentativaFinalizadaResponse;
import br.simulado.etec.tentativas.dto.QuestaoDaTentativaResponse;
import br.simulado.etec.tentativas.dto.TentativaResumoResponse;
import br.simulado.etec.tentativas.service.ResumoNoHistorico;
import br.simulado.etec.tentativas.dto.RespostaDaTentativaResponse;
import br.simulado.etec.tentativas.dto.TentativaResponse;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.service.RespostaSalva;
import br.simulado.etec.tentativas.service.ResultadoDaTentativa;
import br.simulado.etec.tentativas.service.ResumoDaTentativa;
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

	/**
	 * O resumo do histórico (Q17, D217). Os acertos só saem de uma tentativa ENCERRADA: os acertos vêm das respostas salvas, e mostrar
	 * o número de uma tentativa em andamento revelaria o acerto antes do resultado (D75). A nota já é nula enquanto está em andamento.
	 */
	public static TentativaResumoResponse paraResumo(ResumoNoHistorico resumo) {
		Tentativa tentativa = resumo.tentativa();
		Integer acertos = tentativa.emAndamento() ? null : Math.toIntExact(resumo.acertos());
		return new TentativaResumoResponse(tentativa.getPublicId(), tentativa.getProva().getPublicId(),
				tentativa.getProva().getTitulo(), tentativa.getStatus(), tentativa.getIniciadaEm(), tentativa.getPrazoEm(),
				tentativa.getFinalizadaEm(), acertos, tentativa.getNota(), Math.toIntExact(resumo.total()));
	}

	/** O finalizar (D52): a tentativa encerrada e a contagem. Sem questões, sem gabarito. */
	public static TentativaFinalizadaResponse paraFinalizada(ResumoDaTentativa resumo) {
		Tentativa tentativa = resumo.tentativa();
		return new TentativaFinalizadaResponse(tentativa.getPublicId(), tentativa.getStatus(), tentativa.getFinalizadaEm(),
				tentativa.getNota(), resumo.pontuacao().total(), resumo.pontuacao().acertos(), resumo.pontuacao().erros(),
				resumo.pontuacao().emBranco());
	}

	/** O resultado (D89, D209): a única saída do aluno com gabarito e explicação, só de tentativa encerrada. */
	public static ResultadoResponse paraResultado(ResultadoDaTentativa resultado) {
		return new ResultadoResponse(resultado.nota(), resultado.pontuacao().total(), resultado.pontuacao().acertos(),
				resultado.pontuacao().erros(), resultado.pontuacao().emBranco(),
				resultado.itens().stream().map(item -> new ItemDoResultadoResponse(item.ordem(), item.questaoId(),
						item.alternativaMarcada(), item.gabarito(), item.correta(), item.explicacao())).toList());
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
