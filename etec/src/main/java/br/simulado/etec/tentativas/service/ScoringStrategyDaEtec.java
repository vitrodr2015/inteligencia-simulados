package br.simulado.etec.tentativas.service;

import java.util.List;

import org.springframework.stereotype.Component;

import br.simulado.etec.shared.programa.Programa;

/**
 * A regra da ETEC (D3): a nota é a quantidade de acertos, sem percentual e sem desconto por erro. A questão em branco, ou nunca
 * respondida, conta em emBranco e não em erros (D89).
 */
@Component
public class ScoringStrategyDaEtec implements ScoringStrategy {

	@Override
	public Programa programa() {
		return Programa.ETEC;
	}

	@Override
	public Pontuacao pontuar(List<RespostaAvaliada> respostas, int total) {
		if (total < 0 || respostas.size() > total) {
			throw new IllegalArgumentException("Há mais respostas do que questões na tentativa.");
		}
		int acertos = (int) respostas.stream().filter(RespostaAvaliada::acertou).count();
		int marcadas = (int) respostas.stream().filter(resposta -> resposta.alternativa() != null).count();
		return new Pontuacao(acertos, total, acertos, marcadas - acertos, total - marcadas);
	}

}
