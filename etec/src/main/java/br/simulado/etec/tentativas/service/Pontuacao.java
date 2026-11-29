package br.simulado.etec.tentativas.service;

/** O resultado da pontuação (D89): acertos + erros + emBranco = total, e erros não inclui as em branco. */
public record Pontuacao(int nota, int total, int acertos, int erros, int emBranco) {

}
