package br.simulado.etec.auth.repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import br.simulado.etec.auth.model.MotivoRevogacao;
import br.simulado.etec.auth.model.RefreshToken;

/**
 * Todas as mudanças de estado são UPDATE condicional (atômico): o que decide "quem ganhou" é o número de linhas afetadas,
 * nunca uma leitura anterior. O {@code atualizado_em} é gravado à mão (UPDATE em lote não passa pela auditoria).
 */
public interface RefreshTokenRepository extends JpaRepository<RefreshToken, Long> {

	Optional<RefreshToken> findByJti(UUID jti);

	/**
	 * Revoga o refresh SE ele ainda está ativo (não revogado e não vencido). Devolve 1 para quem ganhou e 0 para todos os
	 * outros, inclusive duas requisições simultâneas com o mesmo token: exatamente uma ganha.
	 */
	@Transactional
	@Modifying(flushAutomatically = true)
	@Query("update RefreshToken r set r.revogadoEm = :agora, r.motivoRevogacao = :motivo, r.atualizadoEm = :agora "
			+ "where r.jti = :jti and r.revogadoEm is null and r.expiraEm > :agora")
	int revogarSeAtivo(@Param("jti") UUID jti, @Param("agora") Instant agora, @Param("motivo") MotivoRevogacao motivo);

	/**
	 * Rotação (V17): como {@link #revogarSeAtivo}, mas já grava o jti do sucessor no mesmo UPDATE. Devolve 1 para quem ganhou.
	 * AINDA NÃO é usado pela lógica (etapa seguinte).
	 */
	@Transactional
	@Modifying(flushAutomatically = true)
	@Query("update RefreshToken r set r.revogadoEm = :agora, r.motivoRevogacao = br.simulado.etec.auth.model.MotivoRevogacao.ROTACAO, r.atualizadoEm = :agora, "
			+ "r.substituidoPorJti = :sucessor where r.jti = :jti and r.revogadoEm is null and r.expiraEm > :agora")
	int revogarPorRotacao(@Param("jti") UUID jti, @Param("agora") Instant agora, @Param("sucessor") UUID sucessor);

	/**
	 * Concede o UM reaproveitamento (Q3) de um refresh já rotacionado: só se foi revogado por ROTACAO (nunca por REAPROVEITAMENTO,
	 * Q10), ainda não foi reaproveitado, tem sucessor (Q7: linha anterior à V17 não qualifica) e a rotação foi há no máximo a janela
	 * ({@code limiteDaJanela} = agora menos a janela). Devolve 1 para quem ganhou e 0 para todos os outros. AINDA NÃO é usado.
	 */
	@Transactional
	@Modifying(flushAutomatically = true)
	@Query("update RefreshToken r set r.reaproveitadoEm = :agora, r.atualizadoEm = :agora where r.jti = :jti "
			+ "and r.motivoRevogacao = br.simulado.etec.auth.model.MotivoRevogacao.ROTACAO and r.reaproveitadoEm is null "
			+ "and r.substituidoPorJti is not null and r.revogadoEm >= :limiteDaJanela and r.expiraEm > :agora")
	int reaproveitarSeNaJanela(@Param("jti") UUID jti, @Param("agora") Instant agora,
			@Param("limiteDaJanela") Instant limiteDaJanela);

	/**
	 * Revoga o sucessor ainda ativo com o motivo REAPROVEITAMENTO e grava o par novo que o substituiu (um só filho vivo, Q1).
	 * Devolve 1 se o sucessor estava ativo e 0 se já foi usado, revogado ou venceu. AINDA NÃO é usado.
	 */
	@Transactional
	@Modifying(flushAutomatically = true)
	@Query("update RefreshToken r set r.revogadoEm = :agora, r.motivoRevogacao = br.simulado.etec.auth.model.MotivoRevogacao.REAPROVEITAMENTO, "
			+ "r.atualizadoEm = :agora, r.substituidoPorJti = :novoSucessor where r.jti = :jti and r.revogadoEm is null "
			+ "and r.expiraEm > :agora")
	int revogarSucessorSeAtivo(@Param("jti") UUID jti, @Param("agora") Instant agora, @Param("novoSucessor") UUID novoSucessor);

	/** Revoga todos os refresh ainda não revogados do usuário (D49). Devolve quantos revogou. */
	@Transactional
	@Modifying(flushAutomatically = true)
	@Query("update RefreshToken r set r.revogadoEm = :agora, r.motivoRevogacao = :motivo, r.atualizadoEm = :agora "
			+ "where r.usuarioId = :usuarioId and r.revogadoEm is null")
	int revogarTodosDoUsuario(@Param("usuarioId") Long usuarioId, @Param("agora") Instant agora,
			@Param("motivo") MotivoRevogacao motivo);

	/** Quantos refresh do usuário ainda estão ativos (não revogados e não vencidos). */
	@Query("select count(r) from RefreshToken r where r.usuarioId = :usuarioId and r.revogadoEm is null and r.expiraEm > :agora")
	long contarAtivos(@Param("usuarioId") Long usuarioId, @Param("agora") Instant agora);

	/** Apaga, em lote, as linhas vencidas antes do instante dado. Linha revogada e ainda não vencida NÃO entra (detecta o reuso). */
	@Transactional
	@Modifying
	@Query(value = "DELETE FROM refresh_token WHERE expira_em < :limite LIMIT :lote", nativeQuery = true)
	int apagarVencidasAntesDe(@Param("limite") Instant limite, @Param("lote") int lote);

}
