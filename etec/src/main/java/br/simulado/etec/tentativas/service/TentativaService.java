package br.simulado.etec.tentativas.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import br.simulado.etec.assinatura.model.Recurso;
import br.simulado.etec.assinatura.service.EntitlementsService;
import br.simulado.etec.catalogo.model.Prova;
import br.simulado.etec.catalogo.model.QuestaoVersao;
import br.simulado.etec.catalogo.service.ProvaService;
import br.simulado.etec.catalogo.service.QuestaoService;
import br.simulado.etec.shared.exception.AcessoNegadoException;
import br.simulado.etec.shared.exception.CodigoErro;
import br.simulado.etec.shared.exception.ConflictException;
import br.simulado.etec.shared.exception.InvalidRequestException;
import br.simulado.etec.shared.exception.ResourceNotFoundException;
import br.simulado.etec.shared.persistencia.Restricoes;
import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.model.Resposta;
import br.simulado.etec.tentativas.model.StatusTentativa;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.model.TentativaEvento;
import br.simulado.etec.tentativas.model.TentativaQuestao;
import br.simulado.etec.tentativas.model.TipoDeEvento;
import br.simulado.etec.tentativas.repository.RespostaRepository;
import br.simulado.etec.tentativas.repository.TentativaEventoRepository;
import br.simulado.etec.tentativas.repository.TentativaQuestaoRepository;
import br.simulado.etec.tentativas.repository.TentativaRepository;
import br.simulado.etec.usuarios.model.Usuario;
import br.simulado.etec.usuarios.service.UsuarioService;

/**
 * Regras da tentativa (contrato, seção 6): iniciar, com o snapshot, ler e salvar respostas. O cronômetro é do servidor: o relógio é lido UMA vez,
 * na chegada do pedido e antes de qualquer espera por trava, e esse instante decide tudo no pedido.
 *
 * <p>Transações explícitas, e nenhum método aceita a transação de quem chama (Propagation.NEVER), porque cada etapa precisa ser
 * confirmada por conta própria. Em especial, a EXPIRAÇÃO é uma transação de escrita separada: o GET também a faz (D198), e ela
 * fica gravada mesmo que o resto do pedido falhe depois. Nela, a primeira leitura é a da tentativa com SELECT ... FOR UPDATE, e o
 * estado é conferido de novo sob a trava.
 *
 * <p>Duas tentativas abertas do mesmo aluno na mesma prova (D4, D197): quem decide é o índice único do banco, sem travar a prova
 * nem o usuário. A consulta prévia só dá o 409 no caso comum.
 */
@Service
public class TentativaService {

	private static final Logger LOG = LoggerFactory.getLogger(TentativaService.class);

	private final TentativaRepository tentativas;

	private final TentativaQuestaoRepository snapshot;

	private final TentativaEventoRepository eventos;

	private final RespostaRepository respostas;

	private final EncerramentoDeTentativa encerramento;

	private final RegraDeTempo tempo;

	private final ProvaService provas;

	private final QuestaoService questoes;

	private final UsuarioService usuarios;

	private final EntitlementsService entitlements;

	private final Clock relogio;

	private final TransactionTemplate escrita;

	private final TransactionTemplate leitura;

	public TentativaService(TentativaRepository tentativas, TentativaQuestaoRepository snapshot,
			TentativaEventoRepository eventos, RespostaRepository respostas, EncerramentoDeTentativa encerramento, RegraDeTempo tempo, ProvaService provas,
			QuestaoService questoes, UsuarioService usuarios, EntitlementsService entitlements, Clock relogio,
			PlatformTransactionManager gerenteDeTransacao) {
		this.tentativas = tentativas;
		this.snapshot = snapshot;
		this.eventos = eventos;
		this.respostas = respostas;
		this.encerramento = encerramento;
		this.tempo = tempo;
		this.provas = provas;
		this.questoes = questoes;
		this.usuarios = usuarios;
		this.entitlements = entitlements;
		this.relogio = relogio;
		this.escrita = new TransactionTemplate(gerenteDeTransacao);
		this.leitura = new TransactionTemplate(gerenteDeTransacao);
		this.leitura.setReadOnly(true);
	}

	/**
	 * Inicia uma tentativa (D193). Ordem: prova inexistente ou não publicada (400, o mesmo para as duas, D14) → entitlement (403) →
	 * já há tentativa em andamento nessa prova (409, com o id dela). A aberta que já venceu é expirada e dá lugar à nova (D198).
	 */
	@Transactional(propagation = Propagation.NEVER)
	public TentativaDetalhe iniciar(UsuarioAutenticado quem, UUID provaId) {
		Instant agora = agora();
		leitura.executeWithoutResult(estado -> entitlements.exigir(quem, Recurso.INICIAR_TENTATIVA,
				provaPublicada(provaId).getPrograma().programa()));
		long usuarioId = idDoUsuario(quem);

		Optional<Tentativa> aberta = leitura.execute(estado -> tentativas.buscarAberta(usuarioId, provaId));
		if (aberta.isPresent()) {
			if (!tempo.vencida(aberta.get(), agora)) {
				throw emAndamento(aberta.get().getPublicId());
			}
			expirarSeVencida(aberta.get().getPublicId(), usuarioId, agora);
		}

		UUID criada;
		try {
			criada = escrita.execute(estado -> criar(usuarioId, provaId, agora));
		}
		catch (DataIntegrityViolationException ex) {
			if (!Restricoes.ehUnicidade(ex, Tentativa.UK_ABERTA)) {
				throw ex;
			}
			// Dois pedidos ao mesmo tempo: o índice barrou este. A outra já está confirmada e se lê numa transação NOVA.
			throw leitura.execute(estado -> tentativas.buscarAberta(usuarioId, provaId))
					.map(outra -> (RuntimeException) emAndamento(outra.getPublicId()))
					// A outra deixou de estar aberta no meio do caminho: repetir o pedido resolve (503 RECURSO_OCUPADO).
					.orElseGet(() -> new CannotAcquireLockException("Tentativa concorrente encerrada durante o início."));
		}
		return detalhe(criada, usuarioId, agora);
	}

	/** Lê a tentativa do próprio aluno. A que venceu é expirada, e a expiração gravada, ANTES de responder (D198). */
	@Transactional(propagation = Propagation.NEVER)
	public TentativaDetalhe buscar(UsuarioAutenticado quem, UUID tentativaId) {
		Instant agora = agora();
		long usuarioId = idDoUsuario(quem);
		TentativaDetalhe lida = detalhe(tentativaId, usuarioId, agora);
		if (lida.tentativa().emAndamento() && tempo.vencida(lida.tentativa(), agora)) {
			expirarSeVencida(tentativaId, usuarioId, agora);
			return detalhe(tentativaId, usuarioId, agora);
		}
		return lida;
	}

	/**
	 * Salva a resposta de uma questão (D201 a D203). O relógio é lido primeiro, antes de qualquer espera: é o instante de CHEGADA
	 * que decide a tolerância (Q12). Tudo acontece numa transação com a tentativa travada. Na vencida, essa transação EXPIRA a
	 * tentativa e termina normalmente, devolvendo o estado; o 409 só é lançado DEPOIS do commit, senão o rollback desfaria a
	 * expiração.
	 */
	@Transactional(propagation = Propagation.NEVER)
	public RespostaSalva responder(UsuarioAutenticado quem, UUID tentativaId, UUID questaoId, String alternativa,
			Long tempoGastoMs) {
		Instant agora = agora();
		long usuarioId = idDoUsuario(quem);
		Salvamento resultado;
		try {
			resultado = escrita.execute(estado -> salvar(usuarioId, tentativaId, questaoId, alternativa, tempoGastoMs, agora));
		}
		catch (DataIntegrityViolationException ex) {
			if (!ehEventoRepetido(ex)) {
				throw ex;
			}
			// Quem gravou o encerramento (qualquer dos dois tipos) já confirmou: o motivo é o do que ficou gravado.
			throw encerrada(lerEncerradaAposRecusaDoEvento(tentativaId, usuarioId, ex).tentativa().getStatus());
		}
		if (resultado.encerradaComo() != null) {
			throw encerrada(resultado.encerradaComo());
		}
		return resultado.salva();
	}

	/**
	 * Finaliza a tentativa do aluno (D206, D207). O relógio é lido ANTES de qualquer espera. Na transação, com a tentativa travada
	 * como primeira leitura: em andamento e dentro de prazo mais tolerância, encerra como FINALIZADA; vencida, encerra como EXPIRADA
	 * e responde 200 do mesmo jeito (não há exceção, então nada desfaz a expiração); já encerrada, devolve o que está gravado, sem
	 * recalcular nada e sem gravar nada (idempotente, D52).
	 */
	@Transactional(propagation = Propagation.NEVER)
	public ResumoDaTentativa finalizar(UsuarioAutenticado quem, UUID tentativaId) {
		Instant agora = agora();
		long usuarioId = idDoUsuario(quem);
		try {
			return escrita.execute(estado -> encerrarPeloAluno(usuarioId, tentativaId, agora));
		}
		catch (DataIntegrityViolationException ex) {
			if (!ehEventoRepetido(ex)) {
				throw ex;
			}
			// Quem gravou o encerramento (qualquer dos dois tipos) já confirmou: lê-se o que ficou, numa transação NOVA.
			return lerEncerradaAposRecusaDoEvento(tentativaId, usuarioId, ex);
		}
	}

	private ResumoDaTentativa encerrarPeloAluno(long usuarioId, UUID tentativaId, Instant agora) {
		// PRIMEIRA leitura da transação.
		Tentativa travada = tentativas.buscarDoDonoComTrava(tentativaId, usuarioId)
				.orElseThrow(TentativaService::naoEncontrada);
		if (travada.emAndamento()) {
			if (tempo.vencida(travada, agora)) {
				encerramento.expirar(travada, agora);
			}
			else {
				encerramento.finalizar(travada, agora);
			}
		}
		return resumo(travada);
	}

	private ResumoDaTentativa resumo(Tentativa tentativa) {
		return new ResumoDaTentativa(tentativa, encerramento.pontuar(tentativa));
	}

	/**
	 * O resultado da tentativa ENCERRADA (D209, D210), tudo pelo snapshot. Em andamento = 409 TENTATIVA_EM_ANDAMENTO, sem detalhes
	 * e sem nada da prova. A que já venceu é expirada e gravada antes, como no GET, e então responde.
	 */
	@Transactional(propagation = Propagation.NEVER)
	public ResultadoDaTentativa resultado(UsuarioAutenticado quem, UUID tentativaId) {
		Instant agora = agora();
		long usuarioId = idDoUsuario(quem);
		Lido lido = leitura.execute(estado -> lerResultado(tentativaId, usuarioId));
		if (lido.resultado() == null && tempo.vencida(lido.tentativa(), agora)) {
			expirarSeVencida(tentativaId, usuarioId, agora);
			lido = leitura.execute(estado -> lerResultado(tentativaId, usuarioId));
		}
		if (lido.resultado() == null) {
			throw new ConflictException(CodigoErro.TENTATIVA_EM_ANDAMENTO, "A tentativa ainda está em andamento.");
		}
		return lido.resultado();
	}

	/** A tentativa, as respostas e o snapshot numa leitura só: um encerramento concorrente aparece inteiro ou não aparece. */
	private Lido lerResultado(UUID tentativaId, long usuarioId) {
		Tentativa tentativa = tentativas.buscarDoDono(tentativaId, usuarioId).orElseThrow(TentativaService::naoEncontrada);
		if (tentativa.emAndamento()) {
			return new Lido(tentativa, null);
		}
		List<TentativaQuestao> linhas = snapshot.buscarSnapshot(tentativa);
		Map<Long, QuestaoVersao> versoes = questoes
				.carregarVersoes(linhas.stream().map(linha -> linha.getVersao().getId()).toList()).stream()
				.collect(Collectors.toMap(QuestaoVersao::getId, Function.identity()));
		Map<Long, Resposta> salvas = respostas.buscarDaTentativa(tentativa).stream()
				.collect(Collectors.toMap(resposta -> resposta.getQuestao().getId(), Function.identity()));
		List<ResultadoDaTentativa.Item> itens = linhas.stream().map(linha -> {
			QuestaoVersao versao = versoes.get(linha.getVersao().getId());
			Resposta resposta = salvas.get(linha.getId());
			return new ResultadoDaTentativa.Item(linha.getOrdem(), versao.getQuestao().getPublicId(),
					resposta == null ? null : resposta.getAlternativa(), versao.getGabarito(),
					resposta != null && resposta.isAcertou(), versao.getExplicacao());
		}).toList();
		return new Lido(tentativa, new ResultadoDaTentativa(tentativa.getNota(), encerramento.pontuar(tentativa), itens));
	}

	private record Lido(Tentativa tentativa, ResultadoDaTentativa resultado) {
	}

	/** Ordem (D201): a tentativa (404) → a questão no snapshot (404) → encerrada ou vencida (409) → teto do tempo (400) → grava. */
	private Salvamento salvar(long usuarioId, UUID tentativaId, UUID questaoId, String alternativa, Long tempoGastoMs,
			Instant agora) {
		// PRIMEIRA leitura da transação.
		Tentativa travada = tentativas.buscarDoDonoComTrava(tentativaId, usuarioId)
				.orElseThrow(TentativaService::naoEncontrada);
		TentativaQuestao linha = snapshot.buscarDaQuestao(travada, questaoId)
				.orElseThrow(() -> new ResourceNotFoundException(CodigoErro.QUESTAO_NAO_ENCONTRADA, "Questão não encontrada."));
		if (!travada.emAndamento()) {
			return new Salvamento(travada.getStatus(), null);
		}
		if (tempo.vencida(travada, agora)) {
			encerramento.expirar(travada, agora);
			return new Salvamento(travada.getStatus(), null);
		}
		exigirTempoAteADuracao(travada, tempoGastoMs);

		// O gabarito é o da versão do SNAPSHOT, não o da publicada de hoje (Q15).
		QuestaoVersao versao = questoes.carregarVersoes(List.of(linha.getVersao().getId())).get(0);
		boolean acertou = alternativa != null && alternativa.equals(versao.getGabarito());
		Resposta resposta = respostas.findByQuestao(linha).map(salva -> {
			salva.registrar(alternativa, acertou, tempoGastoMs, agora);
			return salva;
		}).orElseGet(() -> respostas.save(new Resposta(linha, alternativa, acertou, tempoGastoMs, agora)));
		return new Salvamento(null, new RespostaSalva(questaoId, resposta.getAlternativa(), resposta.getTempoGastoMs()));
	}

	/** O teto depende da prova, e por isso vem depois do 404 e do 409 (Q10). */
	private static void exigirTempoAteADuracao(Tentativa tentativa, Long tempoGastoMs) {
		long teto = Duration.ofMinutes(tentativa.getProva().getDuracaoMinutos()).toMillis();
		if (tempoGastoMs != null && tempoGastoMs > teto) {
			throw InvalidRequestException.campoInvalido("tempoGastoMs",
					"O tempo gasto não pode passar da duração da prova (" + teto + " ms).");
		}
	}

	private static ConflictException encerrada(StatusTentativa motivo) {
		return new ConflictException(CodigoErro.TENTATIVA_ENCERRADA, "A tentativa já está encerrada.",
				Map.of("motivo", motivo.name()));
	}

	/** O que a transação de salvar decidiu: ou a tentativa está encerrada (com o motivo), ou a resposta foi salva. */
	private record Salvamento(StatusTentativa encerradaComo, RespostaSalva salva) {
	}

	/**
	 * Expira numa transação de escrita própria. Quem chega depois espera a trava, confere o estado de novo e não faz nada. Se, mesmo
	 * assim, o índice único do evento recusar um segundo "expirada", é porque ela já expirou: não é erro.
	 */
	private void expirarSeVencida(UUID tentativaId, long usuarioId, Instant agora) {
		try {
			escrita.executeWithoutResult(estado -> {
				// PRIMEIRA leitura da transação.
				Tentativa travada = tentativas.buscarDoDonoComTrava(tentativaId, usuarioId)
						.orElseThrow(TentativaService::naoEncontrada);
				if (travada.emAndamento() && tempo.vencida(travada, agora)) {
					encerramento.expirar(travada, agora);
				}
			});
		}
		catch (DataIntegrityViolationException ex) {
			if (!ehEventoRepetido(ex)) {
				throw ex;
			}
			// Já encerrada por quem chegou antes (de qualquer dos dois tipos): não há o que expirar.
			lerEncerradaAposRecusaDoEvento(tentativaId, usuarioId, ex);
		}
	}

	/**
	 * A recusa do índice do evento de encerramento (D211), em QUALQUER cruzamento de tipos: o do tipo (dois "finalizada" ou dois
	 * "expirada") ou o do encerramento (um "finalizada" e um "expirada"). O banco pode citar qualquer um dos dois.
	 */
	private static boolean ehEventoRepetido(DataIntegrityViolationException ex) {
		return Restricoes.ehUnicidade(ex, TentativaEvento.UK_TIPO) || Restricoes.ehUnicidade(ex, TentativaEvento.UK_ENCERRAMENTO);
	}

	/**
	 * Depois da recusa do índice: quem gravou o encerramento já confirmou, e o estado gravado se lê numa transação NOVA (a deste
	 * pedido foi desfeita). Se a tentativa continua EM_ANDAMENTO, o índice recusou um evento sem que o encerramento exista: a
	 * invariante está quebrada (só por SQL direto). Isso é erro do servidor (500 genérico), com log de erro e sem dado pessoal.
	 */
	private ResumoDaTentativa lerEncerradaAposRecusaDoEvento(UUID tentativaId, long usuarioId, DataIntegrityViolationException ex) {
		ResumoDaTentativa gravado = leitura.execute(estado -> resumo(
				tentativas.buscarDoDono(tentativaId, usuarioId).orElseThrow(TentativaService::naoEncontrada)));
		if (gravado.tentativa().emAndamento()) {
			LOG.error("Invariante quebrada: o índice do evento de encerramento recusou o evento da tentativa {}, mas ela continua "
					+ "EM_ANDAMENTO (evento gravado por fora da aplicação?).", tentativaId, ex);
			throw ex;
		}
		LOG.warn("A tentativa {} já estava encerrada como {}.", tentativaId, gravado.tentativa().getStatus());
		return gravado;
	}

	/** A tentativa, o snapshot e o evento de início, numa transação só: tudo ou nada. */
	private UUID criar(long usuarioId, UUID provaId, Instant agora) {
		Prova prova = provaPublicada(provaId);
		// Uma consulta só: cada questão vem com a versão antiga ou com a nova, nunca sem nenhuma (D182).
		List<QuestaoVersao> publicadas = questoes.versoesPublicadas(prova);
		exigirProvaCompleta(prova, publicadas);
		Tentativa nova = tentativas.saveAndFlush(new Tentativa(usuarioId, prova, agora,
				agora.plus(Duration.ofMinutes(prova.getDuracaoMinutos()))));
		snapshot.saveAll(publicadas.stream()
				.map(versao -> new TentativaQuestao(nova, versao, versao.getQuestao().getNumero())).toList());
		eventos.saveAndFlush(new TentativaEvento(nova, TipoDeEvento.INICIADA, agora));
		return nova.getPublicId();
	}

	/**
	 * A prova publicada tem exatamente uma versão publicada para cada numero de 1 a quantidadeQuestoes (D178). A API não consegue
	 * quebrar isso; se só um SQL direto quebrou, é erro do servidor (500, com o log do tratador geral), e nada é gravado (D194).
	 */
	private static void exigirProvaCompleta(Prova prova, List<QuestaoVersao> publicadas) {
		List<Integer> numeros = publicadas.stream().map(versao -> versao.getQuestao().getNumero()).sorted().toList();
		if (!numeros.equals(IntStream.rangeClosed(1, prova.getQuantidadeQuestoes()).boxed().toList())) {
			throw new IllegalStateException("Invariante quebrada: a prova " + prova.getPublicId() + " está publicada e declara "
					+ prova.getQuantidadeQuestoes() + " questões, mas tem versão publicada para os números " + numeros + ".");
		}
	}

	private TentativaDetalhe detalhe(UUID tentativaId, long usuarioId, Instant agora) {
		return leitura.execute(estado -> {
			Tentativa tentativa = tentativas.buscarDoDono(tentativaId, usuarioId).orElseThrow(TentativaService::naoEncontrada);
			List<TentativaQuestao> linhas = snapshot.buscarSnapshot(tentativa);
			Map<Long, QuestaoVersao> versoes = questoes
					.carregarVersoes(linhas.stream().map(linha -> linha.getVersao().getId()).toList()).stream()
					.collect(Collectors.toMap(QuestaoVersao::getId, Function.identity()));
			Map<Long, UUID> questaoDaLinha = linhas.stream().collect(Collectors.toMap(TentativaQuestao::getId,
					linha -> versoes.get(linha.getVersao().getId()).getQuestao().getPublicId()));
			List<RespostaSalva> salvas = respostas.buscarDaTentativa(tentativa).stream()
					.map(resposta -> new RespostaSalva(questaoDaLinha.get(resposta.getQuestao().getId()),
							resposta.getAlternativa(), resposta.getTempoGastoMs()))
					.toList();
			return new TentativaDetalhe(tentativa, linhas.stream()
					.map(linha -> new TentativaDetalhe.QuestaoNaOrdem(linha.getOrdem(), versoes.get(linha.getVersao().getId())))
					.toList(), salvas, tempo.segundosRestantes(tentativa, agora));
		});
	}

	/** O id interno do usuário, lido em transação própria e curta: nunca dentro da que trava a tentativa. */
	private long idDoUsuario(UsuarioAutenticado quem) {
		// O filtro já conferiu o usuário no banco; só falta se ele foi excluído entre uma coisa e outra.
		return usuarios.buscarAtivoPorPublicId(quem.id()).map(Usuario::getId).orElseThrow(AcessoNegadoException::new);
	}

	private Prova provaPublicada(UUID provaId) {
		return provas.buscarPublicada(provaId)
				.orElseThrow(() -> InvalidRequestException.campoInvalido("provaId", "Prova não encontrada."));
	}

	private Instant agora() {
		return relogio.instant().truncatedTo(ChronoUnit.MILLIS);
	}

	private static ResourceNotFoundException naoEncontrada() {
		return new ResourceNotFoundException(CodigoErro.TENTATIVA_NAO_ENCONTRADA, "Tentativa não encontrada.");
	}

	private static ConflictException emAndamento(UUID tentativaId) {
		return new ConflictException(CodigoErro.TENTATIVA_EM_ANDAMENTO, "Já há uma tentativa em andamento nessa prova.",
				Map.of("tentativaId", tentativaId.toString()));
	}

}
