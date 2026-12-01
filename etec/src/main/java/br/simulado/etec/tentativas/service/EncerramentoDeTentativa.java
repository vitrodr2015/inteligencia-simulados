package br.simulado.etec.tentativas.service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import br.simulado.etec.shared.programa.Programa;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.model.TentativaEvento;
import br.simulado.etec.tentativas.model.TipoDeEvento;
import br.simulado.etec.tentativas.repository.RespostaRepository;
import br.simulado.etec.tentativas.repository.TentativaEventoRepository;
import br.simulado.etec.tentativas.repository.TentativaQuestaoRepository;

/**
 * O ÚNICO lugar que encerra uma tentativa (D198, D206): calcula a nota pela regra do programa da prova e grava o evento. Os dois
 * caminhos, FINALIZADA (pelo aluno) e EXPIRADA (ao ler, ao salvar, ao iniciar e, depois, pelo job), passam pela mesma conta.
 * Quem chama já está numa transação de escrita, com a linha da tentativa TRAVADA, e já conferiu, sob a trava, que ela está em
 * andamento. A nota sai das respostas salvas (D204).
 */
@Component
public class EncerramentoDeTentativa {

	private final TentativaQuestaoRepository questoes;

	private final TentativaEventoRepository eventos;

	private final RespostaRepository respostas;

	private final Map<Programa, ScoringStrategy> regras;

	public EncerramentoDeTentativa(TentativaQuestaoRepository questoes, TentativaEventoRepository eventos,
			RespostaRepository respostas, List<ScoringStrategy> regrasDeNota) {
		this.respostas = respostas;
		this.questoes = questoes;
		this.eventos = eventos;
		this.regras = regrasDeNota.stream().collect(Collectors.toMap(ScoringStrategy::programa, Function.identity()));
	}

	/**
	 * Encerra como EXPIRADA. finalizadaEm é o menor entre o prazoEm e o momento (D88): o prazoEm quando ela venceu, e o próprio
	 * momento se um dia for encerrada antes do prazo (exclusão de conta). A nota usa o acerto gravado em cada resposta, que veio da
	 * versão do snapshot: o gabarito de hoje não é consultado (Q15).
	 */
	@Transactional(propagation = Propagation.MANDATORY)
	public void expirar(Tentativa travada, Instant momento) {
		Pontuacao pontuacao = pontuar(travada);
		Instant fim = momento.isBefore(travada.getPrazoEm()) ? momento : travada.getPrazoEm();
		travada.expirar(fim, pontuacao.nota());
		eventos.saveAndFlush(new TentativaEvento(travada, TipoDeEvento.EXPIRADA, momento));
	}

	/**
	 * Encerra como FINALIZADA, a pedido do aluno (D206). finalizadaEm é o instante em que o servidor recebeu o pedido, e quem chama
	 * já conferiu, sob a trava, que ele não passa do prazo mais a tolerância.
	 */
	@Transactional(propagation = Propagation.MANDATORY)
	public void finalizar(Tentativa travada, Instant momento) {
		travada.finalizar(momento, pontuar(travada).nota());
		eventos.saveAndFlush(new TentativaEvento(travada, TipoDeEvento.FINALIZADA, momento));
	}

	/**
	 * A pontuação da tentativa, DERIVADA das respostas salvas e do número de questões do snapshot (D208). Serve ao encerramento e à
	 * leitura do que já foi encerrado: o acerto de cada resposta foi congelado ao salvar, pela versão do snapshot (Q15), e depois
	 * de encerrada nada mais é salvo, então as duas leituras dão sempre o mesmo número.
	 */
	public Pontuacao pontuar(Tentativa tentativa) {
		Programa programa = tentativa.getProva().getPrograma().programa();
		ScoringStrategy regra = regras.get(programa);
		if (regra == null) {
			throw new IllegalStateException("Não há regra de nota para o programa " + programa.codigo() + ".");
		}
		List<RespostaAvaliada> salvas = respostas.buscarDaTentativa(tentativa).stream()
				.map(resposta -> new RespostaAvaliada(resposta.getAlternativa(), resposta.isAcertou())).toList();
		return regra.pontuar(salvas, Math.toIntExact(questoes.countByTentativa(tentativa)));
	}

}
