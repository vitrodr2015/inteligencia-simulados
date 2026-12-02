package br.simulado.etec.tentativas.controller;

import java.time.Clock;
import java.time.Duration;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;

import br.simulado.etec.tentativas.repository.TentativaRepository;
import br.simulado.etec.tentativas.service.EncerramentoDeTentativa;
import br.simulado.etec.tentativas.service.ExpiracaoDeTentativas;
import br.simulado.etec.tentativas.service.ExpiracaoProperties;
import br.simulado.etec.tentativas.service.RegraDeTempo;

/**
 * Ajudantes do job de expiração contra MySQL real (D212 a D214). O banco é compartilhado entre as classes de teste, e a varredura
 * olha o banco inteiro: por isso cada teste começa com a varredura DRENADA (nada vencido pendente), e as contagens que ele confere
 * são só as das tentativas que ele mesmo criou. O agendador fica desligado no contexto de teste; o teste chama o método direto.
 */
abstract class AbstractExpiracaoIntegrationTest extends AbstractRespostaIntegrationTest {

	@Autowired
	protected ExpiracaoDeTentativas job;

	@Autowired
	private TentativaRepository repositorioDeTentativas;

	@Autowired
	private EncerramentoDeTentativa encerramentoDeTentativa;

	@Autowired
	private RegraDeTempo regraDeTempo;

	@Autowired
	private Clock relogioDoContexto;

	@Autowired
	private PlatformTransactionManager gerenteDeTransacao;

	/** Esvazia o que outras classes possam ter deixado vencido. Termina quando uma execução não acha candidata. */
	@BeforeEach
	void drenarAVarredura() {
		for (int execucao = 0; execucao < 100; execucao++) {
			if (job.expirarVencidas().candidatas() == 0) {
				return;
			}
		}
	}

	/** Uma varredura IGUAL à real, mas com o lote dado (os mesmos repositório, relógio, regra e transações do contexto). */
	protected ExpiracaoDeTentativas jobComLote(int lote) {
		return new ExpiracaoDeTentativas(repositorioDeTentativas, encerramentoDeTentativa, regraDeTempo, relogioDoContexto,
				new ExpiracaoProperties(true, Duration.ofMinutes(1), lote), gerenteDeTransacao);
	}

}
