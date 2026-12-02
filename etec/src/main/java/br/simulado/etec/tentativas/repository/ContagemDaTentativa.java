package br.simulado.etec.tentativas.repository;

/**
 * O total de questões do snapshot e a quantidade de acertos gravados de UMA tentativa, como a consulta agrupada do histórico os
 * devolve (D218). O acerto de cada resposta foi congelado ao salvar, pela versão do snapshot (Q15).
 */
public record ContagemDaTentativa(Long tentativaId, long total, long acertos) {

}
