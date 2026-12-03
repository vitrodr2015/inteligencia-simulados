package br.simulado.etec.auth.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.NoTransactionException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

import br.simulado.etec.auth.dto.TokensResponse;
import br.simulado.etec.auth.model.MotivoRevogacao;
import br.simulado.etec.auth.model.RefreshToken;
import br.simulado.etec.auth.repository.RefreshTokenRepository;
import br.simulado.etec.shared.exception.InvalidTokenException;
import br.simulado.etec.shared.security.JwtTokenProvider;
import br.simulado.etec.shared.security.JwtTokenProvider.ClaimsDoToken;
import br.simulado.etec.shared.security.JwtTokenProvider.TipoToken;
import br.simulado.etec.shared.security.JwtTokenProvider.TokenEmitido;
import br.simulado.etec.usuarios.model.Usuario;
import br.simulado.etec.usuarios.service.UsuarioService;

/**
 * O ciclo de vida do refresh token e das sessões (Módulo 13B, D133 a D137). Só o {@code jti} vai ao banco, nunca o token.
 * Tudo que decide "quem ganhou" é UPDATE condicional; nada daqui lança exceção de dentro de uma transação que desfaria uma
 * revogação: quem precisa do 401 depois de revogar em massa o faz FORA da transação (ver {@link AuthService#refresh}).
 *
 * <p>Nenhum método loga token, jti, e-mail ou senha.
 */
@Service
public class SessaoService {

	private static final Logger LOG = LoggerFactory.getLogger(SessaoService.class);

	/** Linhas vencidas só são apagadas depois deste prazo (a margem de segurança da limpeza). */
	static final Duration RETENCAO_APOS_VENCER = Duration.ofDays(1);

	/** Linhas apagadas por rodada da limpeza. */
	static final int LOTE_DA_LIMPEZA = 1000;

	private final RefreshTokenRepository refreshTokens;

	private final JwtTokenProvider tokens;

	private final UsuarioService usuarios;

	private final Clock relogio;

	private final SessoesProperties sessoesProperties;

	public SessaoService(RefreshTokenRepository refreshTokens, JwtTokenProvider tokens, UsuarioService usuarios,
			Clock relogio, SessoesProperties sessoesProperties) {
		this.refreshTokens = refreshTokens;
		this.tokens = tokens;
		this.usuarios = usuarios;
		this.relogio = relogio;
		this.sessoesProperties = sessoesProperties;
	}

	/**
	 * Emite um par novo para o usuário (signin) e grava o refresh. A gravação é a ÚLTIMA coisa: se falhar, nenhum token sai.
	 */
	public TokensResponse iniciar(Usuario usuario) {
		Par par = emitirPar(usuario);
		refreshTokens.save(par.registro(usuario));
		return par.resposta();
	}

	/**
	 * Rotação, com a janela de reaproveitamento (Q1 a Q10; tabela B3 do plano). Tudo numa transação; devolve vazio para quem
	 * PERDEU (token já usado, fora da janela, revogado, vencido ou desconhecido), e quem decide se isso é um REUSO é
	 * {@link #foiRotacionado}, FORA desta transação. Nunca lança exceção por perder.
	 *
	 * <ol>
	 * <li><b>Rotação normal:</b> o par novo é emitido ANTES, para conhecer o jti do sucessor, e {@code revogarPorRotacao} revoga o
	 * refresh antigo (ROTACAO) gravando o sucessor no mesmo UPDATE. Se afetou 1 linha, insere o novo e pronto.</li>
	 * <li><b>Reaproveitamento</b> (janela ligada), na ordem de locks T0, T1, T2: (a) {@code reaproveitarSeNaJanela(T0)} exige 1
	 * linha (ROTACAO, ainda não reaproveitado, com sucessor, dentro da janela); (b) {@code revogarSucessorSeAtivo(T1)} exige 1
	 * linha (o sucessor ainda não foi usado) e grava T2 como sucessor; (c) insere T2. Se (a) ou (b) afetar 0 linhas, a transação
	 * é marcada para ROLLBACK (desfaz até o {@code reaproveitado_em} de T0) e devolve vazio.</li>
	 * </ol>
	 *
	 * <p>O par gerado no passo 1 é reaproveitado como T2 (nada dele foi persistido antes). O access token do par antigo não muda
	 * e a versão do token NÃO sobe aqui.
	 */
	@Transactional
	public Optional<TokensResponse> rotacionar(ClaimsDoToken claims, Usuario usuario) {
		UUID jti = UUID.fromString(claims.jti());
		Instant agora = relogio.instant();
		Par par = emitirPar(usuario);
		UUID jtiDoNovo = UUID.fromString(par.refresh().jti());
		if (refreshTokens.revogarPorRotacao(jti, agora, jtiDoNovo) == 1) {
			refreshTokens.save(par.registro(usuario));
			return Optional.of(par.resposta());
		}
		if (!sessoesProperties.ligada()) {
			return Optional.empty();
		}
		Instant limiteDaJanela = agora.minus(sessoesProperties.janelaDeReaproveitamento());
		if (refreshTokens.reaproveitarSeNaJanela(jti, agora, limiteDaJanela) != 1) {
			return Optional.empty();
		}
		RefreshToken antigo = refreshTokens.findByJti(jti).orElse(null);
		if (antigo == null || !usuario.getId().equals(antigo.getUsuarioId()) || antigo.getSubstituidoPorJti() == null
				|| refreshTokens.revogarSucessorSeAtivo(antigo.getSubstituidoPorJti(), agora, jtiDoNovo) != 1) {
			desfazerATransacao();
			return Optional.empty();
		}
		refreshTokens.save(par.registro(usuario));
		LOG.info("Refresh reaproveitado na janela (usuário {}, {} ms depois da rotação).", usuario.getId(),
				Duration.between(antigo.getRevogadoEm(), agora).toMillis());
		return Optional.of(par.resposta());
	}

	/**
	 * O refresh que não rotacionou é um REUSO (D49/D134)? É, quando foi revogado por ROTACAO ou REAPROVEITAMENTO e a regra do
	 * reaproveitamento não o salva (Q13):
	 * <ul>
	 * <li>revogado por REAPROVEITAMENTO: sempre REUSO, mesmo dentro da janela (Q10);</li>
	 * <li>revogado por ROTACAO: REUSO se a janela está desligada, se não tem sucessor (linha anterior à V17), se a janela venceu
	 * (exatamente a janela ainda vale), se já foi reaproveitado, se o sucessor não existe ou já foi usado (ROTACAO ou
	 * REAPROVEITAMENTO); e SÓ 401 se o sucessor foi encerrado de propósito (logout, troca de senha, reuso, exclusão);</li>
	 * <li>ativo (vencido), desconhecido ou revogado por logout, troca de senha, reuso ou exclusão: só 401.</li>
	 * </ul>
	 * Quando devolve true, loga um WARN com o motivo, sem jti, token nem e-mail.
	 */
	@Transactional(readOnly = true)
	public boolean foiRotacionado(String jti) {
		Optional<RefreshToken> achado = refreshTokens.findByJti(UUID.fromString(jti));
		if (achado.isEmpty()) {
			return false;
		}
		RefreshToken token = achado.get();
		MotivoRevogacao motivo = token.getMotivoRevogacao();
		if (motivo == MotivoRevogacao.REAPROVEITAMENTO) {
			return reuso(token, "token já substituído por reaproveitamento");
		}
		if (motivo != MotivoRevogacao.ROTACAO) {
			return false;
		}
		if (!sessoesProperties.ligada() || token.getSubstituidoPorJti() == null) {
			return reuso(token, "token já rotacionado, sem janela aplicável");
		}
		Instant limiteDaJanela = relogio.instant().minus(sessoesProperties.janelaDeReaproveitamento());
		if (token.getRevogadoEm().isBefore(limiteDaJanela)) {
			return reuso(token, "janela vencida");
		}
		if (token.getReaproveitadoEm() != null) {
			return reuso(token, "já reaproveitado");
		}
		MotivoRevogacao motivoDoFilho = refreshTokens.findByJti(token.getSubstituidoPorJti()).map(f -> f.getMotivoRevogacao())
				.orElse(null);
		if (motivoDoFilho == null) {
			return reuso(token, "sucessor ausente ou ainda sem uso, reaproveitamento não concedido");
		}
		if (motivoDoFilho == MotivoRevogacao.ROTACAO || motivoDoFilho == MotivoRevogacao.REAPROVEITAMENTO) {
			return reuso(token, "filho já usado");
		}
		return false;
	}

	private static boolean reuso(RefreshToken token, String motivo) {
		LOG.warn("Refresh reutilizado ({}): usuário {}; todas as sessões serão encerradas.", motivo, token.getUsuarioId());
		return true;
	}

	/** Marca a transação para rollback sem lançar exceção (o chamador ainda devolve o vazio). Sem transação, não faz nada. */
	private static void desfazerATransacao() {
		try {
			TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
		}
		catch (NoTransactionException e) {
			// fora de uma transação (teste unitário): nada a desfazer
		}
	}

	/**
	 * Encerra TODAS as sessões do usuário: revoga todos os refresh ainda ativos e incrementa a versão do token (que derruba
	 * os access tokens vivos), de forma ATÔMICA (uma transação). Chamado pelo reuso, pela troca de senha e, no futuro, pela
	 * exclusão da conta. Participa da transação de quem chama; sozinho, abre a sua.
	 */
	@Transactional
	public void encerrarTodasAsSessoes(Long usuarioId, MotivoRevogacao motivo) {
		Instant agora = relogio.instant();
		int revogados = refreshTokens.revogarTodosDoUsuario(usuarioId, agora, motivo);
		usuarios.incrementarVersaoDoToken(usuarioId, agora);
		LOG.debug("Sessões encerradas (motivo {}): {} refresh revogados.", motivo, revogados);
	}

	/**
	 * Logout (D15, D107): revoga SÓ o refresh enviado, quando a assinatura é válida. Idempotente e sem erro para qualquer
	 * texto (malformado, desconhecido, vencido, já revogado ou de outro tipo). NÃO derruba o access token vivo (no máximo
	 * 15 minutos): o logout é anônimo e não sabe de qual sessão veio o access.
	 */
	public void logout(String refreshToken) {
		ClaimsDoToken claims;
		try {
			claims = tokens.validar(refreshToken, TipoToken.REFRESH);
		}
		catch (InvalidTokenException e) {
			return;
		}
		refreshTokens.revogarSeAtivo(UUID.fromString(claims.jti()), relogio.instant(), MotivoRevogacao.LOGOUT);
	}

	/** Apaga, em lotes, as linhas vencidas há mais de 1 dia. Devolve o total. */
	public int limparVencidas() {
		Instant limite = relogio.instant().minus(RETENCAO_APOS_VENCER);
		int total = 0;
		int apagadas;
		do {
			apagadas = refreshTokens.apagarVencidasAntesDe(limite, LOTE_DA_LIMPEZA);
			total += apagadas;
		}
		while (apagadas >= LOTE_DA_LIMPEZA);
		return total;
	}

	private Par emitirPar(Usuario usuario) {
		String papel = usuario.getPapel().name();
		int versao = usuario.getVersaoToken();
		String access = tokens.emitir(TipoToken.ACCESS, usuario.getPublicId(), papel, versao).valor();
		TokenEmitido refresh = tokens.emitir(TipoToken.REFRESH, usuario.getPublicId(), papel, versao);
		return new Par(new TokensResponse(access, refresh.valor(), TokensResponse.TIPO, tokens.validadeDoAccessEmSegundos()),
				refresh);
	}

	/** O par emitido e o refresh dele (jti e validade) para gravar. */
	private record Par(TokensResponse resposta, TokenEmitido refresh) {

		RefreshToken registro(Usuario usuario) {
			return new RefreshToken(UUID.fromString(refresh.jti()), usuario.getId(), refresh.expiraEm());
		}

	}

}
