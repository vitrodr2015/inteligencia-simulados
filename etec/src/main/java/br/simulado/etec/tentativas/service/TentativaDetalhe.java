package br.simulado.etec.tentativas.service;

import java.util.List;

import br.simulado.etec.catalogo.model.QuestaoVersao;
import br.simulado.etec.tentativas.model.Tentativa;

/**
 * Uma tentativa como o serviço a entrega: com a prova carregada, o snapshot na ordem das questões e o tempo que falta, calculado
 * com o mesmo instante que decidiu o resto do pedido. A versão traz o gabarito: quem monta a saída do aluno é o mapper, num DTO
 * próprio (D75).
 */
public record TentativaDetalhe(Tentativa tentativa, List<QuestaoNaOrdem> questoes, List<RespostaSalva> respostas,
		Long tempoRestanteSegundos) {

	public record QuestaoNaOrdem(int ordem, QuestaoVersao versao) {

	}

}
