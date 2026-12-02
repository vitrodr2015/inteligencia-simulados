package br.simulado.etec.tentativas.service;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.repository.TentativaRepository;

/**
 * A varredura que expira as tentativas vencidas e que ninguém mais tocou (D88, D212, D213). "Vencida" é a MESMA regra dos pedidos
 * ao vivo ({@link RegraDeTempo}): agora depois de prazoEm mais a tolerância, e nunca só o prazo.
 *
 * <p>O relógio é lido UMA vez por execução, e esse instante vale para todas as tentativas dela. Os ids candidatos vêm de uma
 * leitura sem trava, pelo índice (status, prazo_em). Cada tentativa é expirada numa transação PRÓPRIA, cuja primeira leitura é a
 * tentativa com {@code FOR UPDATE SKIP LOCKED} e com o estado conferido NA MESMA consulta (ainda em andamento e ainda vencida):
 * <ul>
 * <li>quem chegou antes (um GET, um finalizar, um PUT, outro job) e já encerrou ou segura a linha faz a tentativa ser PULADA, sem
 * esperar e sem escrever: o pedido ao vivo a expira, ou o job a pega na execução seguinte;</li>
 * <li>a falha de uma tentativa desfaz só a dela e não derruba as outras.</li>
 * </ul>
 * O máximo por execução é o lote da configuração. É o mesmo {@link EncerramentoDeTentativa#expirar} dos pedidos ao vivo: nota das
 * respostas salvas, finalizadaEm = prazoEm e um só evento "expirada".
 *
 * <p>Limitação aceita (Q12, seção 11 do contrato): quem expira lê o próprio relógio e pode pegar a trava antes de uma resposta que
 * chegou no prazo, no fim da tolerância. A janela é de milissegundos, e não há folga extra no job.
 */
@Service
public class ExpiracaoDeTentativas {

	private static final Logger LOG = LoggerFactory.getLogger(ExpiracaoDeTentativas.class);

	private final TentativaRepository tentativas;

	private final EncerramentoDeTentativa encerramento;

	private final RegraDeTempo tempo;

	private final Clock relogio;

	private final ExpiracaoProperties propriedades;

	private final TransactionTemplate escrita;

	private final TransactionTemplate leitura;

	public ExpiracaoDeTentativas(TentativaRepository tentativas, EncerramentoDeTentativa encerramento, RegraDeTempo tempo,
			Clock relogio, ExpiracaoProperties propriedades, PlatformTransactionManager gerenteDeTransacao) {
		this.tentativas = tentativas;
		this.encerramento = encerramento;
		this.tempo = tempo;
		this.relogio = relogio;
		this.propriedades = propriedades;
		this.escrita = new TransactionTemplate(gerenteDeTransacao);
		this.leitura = new TransactionTemplate(gerenteDeTransacao);
		this.leitura.setReadOnly(true);
	}

	/** O que uma execução fez: quantas expirou, quantas pulou (já encerradas ou seguradas por outro) e quantas falharam. */
	public record Resumo(int candidatas, int expiradas, int puladas, int falhas) {
	}

	/** Uma execução da varredura. Nunca lança por causa de UMA tentativa: a falha dela vira contagem e log. */
	@Transactional(propagation = Propagation.NEVER)
	public Resumo expirarVencidas() {
		Instant agora = relogio.instant().truncatedTo(ChronoUnit.MILLIS);
		List<Long> candidatas = leitura.execute(estado -> tentativas
				.idsVencidas(tempo.limiteDosPrazosVencidos(agora), PageRequest.of(0, propriedades.lote())));
		Resumo resumo = processar(candidatas, agora);
		if (candidatas.isEmpty()) {
			LOG.debug("Expiração de tentativas: nenhuma vencida.");
		}
		else {
			LOG.info("Expiração de tentativas: {} candidatas, {} expiradas, {} puladas (já encerradas ou em uso) e {} falhas.",
					resumo.candidatas(), resumo.expiradas(), resumo.puladas(), resumo.falhas());
		}
		return resumo;
	}

	/**
	 * A varredura do PRÓPRIO usuário (Q18, D219): as vencidas DELE, com um instante único, a mesma regra, o mesmo {@link #expirarUma}
	 * (uma transação curta por tentativa, com SKIP LOCKED) e o mesmo lote do job. Nunca toca em tentativa de outro usuário: o dono vai
	 * na consulta dos ids. A que um pedido ao vivo segura é pulada, sem esperar.
	 */
	@Transactional(propagation = Propagation.NEVER)
	public Resumo expirarVencidasDoUsuario(long usuarioId) {
		Instant agora = relogio.instant().truncatedTo(ChronoUnit.MILLIS);
		List<Long> candidatas = leitura.execute(estado -> tentativas.idsVencidasDoUsuario(usuarioId,
				tempo.limiteDosPrazosVencidos(agora), PageRequest.of(0, propriedades.lote())));
		Resumo resumo = processar(candidatas, agora);
		LOG.debug("Expiração antes do histórico: {} candidatas, {} expiradas, {} puladas e {} falhas.", resumo.candidatas(),
				resumo.expiradas(), resumo.puladas(), resumo.falhas());
		return resumo;
	}

	/** Expira cada candidata na sua transação: a falha de uma vira contagem e log, e as outras seguem. */
	private Resumo processar(List<Long> candidatas, Instant agora) {
		int expiradas = 0;
		int puladas = 0;
		int falhas = 0;
		for (Long id : candidatas) {
			try {
				if (expirarUma(id, agora)) {
					expiradas++;
				}
				else {
					puladas++;
				}
			}
			catch (RuntimeException ex) {
				falhas++;
				LOG.warn("Não foi possível expirar a tentativa {}; as outras seguem.", id, ex);
			}
		}
		return new Resumo(candidatas.size(), expiradas, puladas, falhas);
	}

	/**
	 * Expira UMA tentativa, numa transação própria, com o instante dado. A primeira leitura é a tentativa travada com SKIP LOCKED e
	 * conferida na consulta; sem linha (encerrada, ainda no prazo ou em uso por outro), não faz nada. Devolve se expirou.
	 */
	@Transactional(propagation = Propagation.NEVER)
	public boolean expirarUma(long tentativaId, Instant agora) {
		return Boolean.TRUE.equals(escrita.execute(estado -> {
			// PRIMEIRA leitura da transação.
			Tentativa travada = tentativas.buscarVencidaComTrava(tentativaId, tempo.limiteDosPrazosVencidos(agora)).orElse(null);
			if (travada == null) {
				return false;
			}
			encerramento.expirar(travada, agora);
			return true;
		}));
	}

}
