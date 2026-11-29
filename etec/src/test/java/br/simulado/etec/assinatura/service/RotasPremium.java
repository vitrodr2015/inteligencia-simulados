package br.simulado.etec.assinatura.service;

import java.util.List;

/**
 * O REGISTRO das rotas premium (D140). Todo endpoint que passa a depender de um recurso do serviço de entitlements entra aqui,
 * no próprio PR, e o teste {@link RotasPremiumNegamTudoTest} troca a política por uma que nega tudo e exige 403
 * {@code ENTITLEMENT_NEGADO} em CADA rota registrada: um chamador que esquece a consulta responde 200 e quebra o build.
 *
 * <p>Há a rota de teste e a primeira rota premium de verdade, POST /tentativas. Como o entitlement vem DEPOIS de a prova ser
 * achada (D193), o corpo dela precisa de uma prova publicada: o teste a cria e troca o marcador {@link #PROVA_PUBLICADA}.
 */
final class RotasPremium {

	/** Uma rota premium: método, caminho e corpo (JSON), todos de teste. */
	record Rota(String metodo, String caminho, String corpo) {

		@Override
		public String toString() {
			return metodo + " " + caminho;
		}

	}

	/** No corpo, é trocado pelo id de uma prova publicada que o teste cria. */
	static final String PROVA_PUBLICADA = "{provaPublicadaId}";

	static final List<Rota> TODAS = List.of(new Rota("POST", "/api/v1/teste/premium/consultando", "{}"),
			new Rota("POST", "/api/v1/tentativas", "{\"provaId\":\"" + PROVA_PUBLICADA + "\"}"));

	private RotasPremium() {
	}

}
