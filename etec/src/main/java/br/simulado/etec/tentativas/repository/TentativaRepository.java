package br.simulado.etec.tentativas.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import br.simulado.etec.tentativas.model.Tentativa;
import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;

/** O dono vai sempre NA consulta: tentativa de outro aluno é indistinguível da inexistente (D195). */
public interface TentativaRepository extends JpaRepository<Tentativa, Long>, JpaSpecificationExecutor<Tentativa> {

	/** A página do histórico (D216) com a prova junto, para o título sair sem uma consulta por item. */
	@Override
	@EntityGraph(attributePaths = "prova")
	Page<Tentativa> findAll(Specification<Tentativa> filtros, Pageable pagina);

	@Query("select t from Tentativa t join fetch t.prova where t.publicId = :publicId and t.usuarioId = :usuarioId")
	Optional<Tentativa> buscarDoDono(@Param("publicId") UUID publicId, @Param("usuarioId") Long usuarioId);

	/** SELECT ... FOR UPDATE só da linha da tentativa (sem junção: não trava a prova nem o usuário). */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select t from Tentativa t where t.publicId = :publicId and t.usuarioId = :usuarioId")
	Optional<Tentativa> buscarDoDonoComTrava(@Param("publicId") UUID publicId, @Param("usuarioId") Long usuarioId);

	@Query("select t from Tentativa t where t.usuarioId = :usuarioId and t.prova.publicId = :provaId "
			+ "and t.status = br.simulado.etec.tentativas.model.StatusTentativa.EM_ANDAMENTO")
	Optional<Tentativa> buscarAberta(@Param("usuarioId") Long usuarioId, @Param("provaId") UUID provaId);

	/**
	 * Os ids das tentativas em andamento com prazo vencido (prazoEm antes do limite), as mais antigas primeiro, até o tamanho da
	 * página. Leitura sem trava, pelo índice (status, prazo_em) da V12 (D213).
	 */
	@Query("select t.id from Tentativa t where t.status = br.simulado.etec.tentativas.model.StatusTentativa.EM_ANDAMENTO "
			+ "and t.prazoEm < :limite order by t.prazoEm, t.id")
	List<Long> idsVencidas(@Param("limite") Instant limite, Pageable pagina);

	/**
	 * Os ids das tentativas em andamento DESSE usuário com prazo vencido (prazoEm antes do limite), as mais antigas primeiro (Q18,
	 * D219). O dono vai na consulta: nunca devolve tentativa de outro usuário.
	 */
	@Query("select t.id from Tentativa t where t.usuarioId = :usuarioId "
			+ "and t.status = br.simulado.etec.tentativas.model.StatusTentativa.EM_ANDAMENTO "
			+ "and t.prazoEm < :limite order by t.prazoEm, t.id")
	List<Long> idsVencidasDoUsuario(@Param("usuarioId") Long usuarioId, @Param("limite") Instant limite, Pageable pagina);

	/**
	 * A tentativa travada (SELECT ... FOR UPDATE SKIP LOCKED, só da linha dela) SE ainda estiver em andamento e vencida: a conferência
	 * do estado vai na mesma consulta. Linha encerrada, ainda no prazo ou segura por outra transação = vazio, sem esperar (D213). O
	 * timeout -2 do JPA é o SKIP LOCKED do Hibernate.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "-2"))
	@Query("select t from Tentativa t where t.id = :id and t.status = br.simulado.etec.tentativas.model.StatusTentativa.EM_ANDAMENTO "
			+ "and t.prazoEm < :limite")
	Optional<Tentativa> buscarVencidaComTrava(@Param("id") Long id, @Param("limite") Instant limite);

}
