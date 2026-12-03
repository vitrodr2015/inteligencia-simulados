package br.simulado.etec.auth.service;

import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import br.simulado.etec.auth.dto.RefreshRequest;
import br.simulado.etec.auth.dto.RegistroRequest;
import br.simulado.etec.auth.dto.SigninRequest;
import br.simulado.etec.auth.dto.TokensResponse;
import br.simulado.etec.auth.model.MotivoRevogacao;
import br.simulado.etec.shared.exception.CredenciaisInvalidasException;
import br.simulado.etec.shared.exception.InvalidTokenException;
import br.simulado.etec.shared.security.JwtTokenProvider;
import br.simulado.etec.shared.security.JwtTokenProvider.ClaimsDoToken;
import br.simulado.etec.shared.security.JwtTokenProvider.TipoToken;
import br.simulado.etec.shared.security.limite.Escopo;
import br.simulado.etec.shared.security.limite.LimiteDeTentativas;
import br.simulado.etec.shared.security.limite.RateLimitProperties;
import br.simulado.etec.usuarios.model.Usuario;
import br.simulado.etec.usuarios.service.UsuarioService;

/**
 * Cadastro, signin, refresh e logout (contrato, seção 3). O refresh é guardado e rotacionado pelo {@link SessaoService}
 * (D133 a D137).
 *
 * <p><b>Este service NÃO pode ser {@code @Transactional}</b> (nem os seus chamadores). No refresh, a revogação em massa do
 * REUSO precisa GRAVAR mesmo com a resposta 401: ela roda e termina a sua transação no {@link SessaoService}, e só DEPOIS
 * a exceção sai daqui, fora de qualquer transação. O mesmo vale para os contadores do limite (REQUIRES_NEW).
 *
 * <p><b>Signin sem pistas.</b> Usuário inexistente, conta excluída, e-mail de formato inválido, senha errada, senha
 * vazia e senha acima de 72 bytes terminam na mesma exceção, e TODAS passam por UMA comparação de BCrypt (com um
 * hash fictício quando não há usuário válido), para o tempo de resposta não revelar qual foi a falha. A senha acima
 * de 72 bytes nunca é comparada com o hash real: o BCrypt a truncaria em silêncio e um sufixo qualquer entraria.
 *
 * <p><b>Limite de tentativas (D128).</b> O signin CONTA ANTES de conferir a senha: primeiro e-mail+origem, depois a origem
 * (só se o primeiro não estourou). Assim, mesmo com requisições simultâneas, no máximo {@code limite} chegam ao BCrypt. Cada
 * contador grava numa transação própria (o 401 não o desfaz) e a exceção 429 sai ANTES de qualquer BCrypt. No sucesso, o
 * contador de e-mail+origem é apagado e a origem recebe de volta a ocorrência (ela conta só falhas). A chave é o e-mail
 * normalizado, exista ele ou não: a resposta e o tempo do 429 não dizem nada sobre a conta.
 */
@Service
public class AuthService {

	/** Limite do BCrypt, em bytes UTF-8 (o contrato manda 72). */
	static final int TAMANHO_MAXIMO_DA_SENHA_EM_BYTES = 72;

	/** Tamanho máximo do e-mail (coluna); acima disso nem se consulta o banco. */
	static final int TAMANHO_MAXIMO_DO_EMAIL = 255;

	/** Texto usado na comparação quando a senha enviada não pode ser comparada (acima de 72 bytes). */
	private static final String SENHA_DE_COMPARACAO = "texto-so-para-gastar-o-mesmo-tempo";

	private final UsuarioService usuarios;

	private final PasswordEncoder encoder;

	private final JwtTokenProvider tokens;

	private final LimiteDeTentativas limite;

	private final RateLimitProperties limites;

	/** Hash de uma senha aleatória descartada, gerado com o mesmo encoder (e portanto o mesmo custo) dos reais. */
	private final String hashFicticio;

	private final SessaoService sessoes;

	public AuthService(UsuarioService usuarios, PasswordEncoder encoder, JwtTokenProvider tokens,
			LimiteDeTentativas limite, RateLimitProperties limites, SessaoService sessoes) {
		this.sessoes = sessoes;
		this.usuarios = usuarios;
		this.encoder = encoder;
		this.tokens = tokens;
		this.limite = limite;
		this.limites = limites;
		this.hashFicticio = encoder.encode(UUID.randomUUID().toString());
	}

	/** Cria o aluno. O e-mail já chega normalizado e todos os campos já foram validados no formato. */
	public Usuario registrar(RegistroRequest dados) {
		return usuarios.criarAluno(dados.nome(), dados.email(), dados.senha(), dados.dataNascimento(),
				dados.aceiteTermosVersao());
	}

	/**
	 * @param origem a origem normalizada da requisição ({@code OrigemDaRequisicao}); nunca vai para log nem banco em claro
	 * @throws br.simulado.etec.shared.exception.LimiteExcedidoException 429, antes de qualquer BCrypt
	 */
	public TokensResponse signin(SigninRequest dados, String origem) {
		String email = dados.email();
		String senha = dados.senha();

		// A origem vem primeiro no valor: o corte de 255 caracteres do e-mail nunca a remove.
		String emailEOrigem = origem + "|" + email;
		limite.consumir(Escopo.SIGNIN_EMAIL_ORIGEM, emailEOrigem, limites.signinEmailOrigem());
		limite.consumir(Escopo.SIGNIN_ORIGEM, origem, limites.signinOrigem());

		Optional<Usuario> usuario = (email.length() > TAMANHO_MAXIMO_DO_EMAIL) ? Optional.empty()
				: usuarios.buscarPorEmail(email);
		boolean usuarioValido = usuario.isPresent() && usuario.get().getExcluidoEm() == null;
		boolean senhaCabeNoBcrypt = senha.getBytes(StandardCharsets.UTF_8).length <= TAMANHO_MAXIMO_DA_SENHA_EM_BYTES;
		boolean comparaComOHashReal = usuarioValido && senhaCabeNoBcrypt;

		// Sempre exatamente UMA comparação, em todos os caminhos.
		String hash = comparaComOHashReal ? usuario.get().getSenhaHash() : hashFicticio;
		String candidata = senhaCabeNoBcrypt ? senha : SENHA_DE_COMPARACAO;
		boolean confere = encoder.matches(candidata, hash);

		if (!(comparaComOHashReal && confere)) {
			throw new CredenciaisInvalidasException();
		}
		// Sucesso: zera o e-mail+origem e devolve a ocorrência à origem (que só conta falhas).
		limite.zerar(Escopo.SIGNIN_EMAIL_ORIGEM, emailEOrigem);
		limite.devolver(Escopo.SIGNIN_ORIGEM, origem);
		return sessoes.iniciar(usuario.get());
	}

	/**
	 * Troca um refresh válido por um par novo, com ROTAÇÃO (D133): o refresh usado é revogado por UPDATE condicional, na mesma
	 * transação que insere o novo. Todo caso de falha é o mesmo 401 TOKEN_INVALIDO. O usuário é recarregado do banco (excluído
	 * = 401), a versão do token tem de ser a dele (D136) e um access token enviado aqui dá 401 (D107).
	 *
	 * <p><b>Janela de reaproveitamento:</b> um refresh recém-rotacionado e cujo sucessor ainda não foi usado pode ser trocado UMA vez
	 * na janela ({@code app.sessoes.janela-de-reaproveitamento}), com um par novo; a lógica e a tabela de casos estão no {@link SessaoService}.
	 *
	 * <p><b>Reuso (D134):</b> se o refresh já foi ROTACIONADO (ou substituído por um reaproveitamento) e a janela não o salva, é sinal de roubo: revoga TODOS os refresh do usuário e
	 * incrementa a versão do token (derruba os access vivos), numa transação própria que TERMINA antes de a exceção sair
	 * daqui, e só então responde 401. Refresh vencido, desconhecido ou revogado por outro motivo dá só 401.
	 */
	public TokensResponse refresh(RefreshRequest dados) {
		ClaimsDoToken claims = tokens.validar(dados.refreshToken(), TipoToken.REFRESH);
		Usuario usuario = usuarios.buscarAtivoPorPublicId(claims.usuarioId()).orElseThrow(InvalidTokenException::new);
		if (claims.versao() != usuario.getVersaoToken()) {
			throw new InvalidTokenException();
		}
		Optional<TokensResponse> par = sessoes.rotacionar(claims, usuario);
		if (par.isPresent()) {
			return par.get();
		}
		if (sessoes.foiRotacionado(claims.jti())) {
			sessoes.encerrarTodasAsSessoes(usuario.getId(), MotivoRevogacao.REUSO);
		}
		throw new InvalidTokenException();
	}

	/**
	 * Logout (D15, D107, D135): 204 para qualquer texto, e revoga só o refresh enviado, quando a assinatura é válida. Não
	 * derruba o access token vivo (no máximo 15 minutos).
	 */
	public void logout(RefreshRequest dados) {
		sessoes.logout(dados.refreshToken());
	}

}
