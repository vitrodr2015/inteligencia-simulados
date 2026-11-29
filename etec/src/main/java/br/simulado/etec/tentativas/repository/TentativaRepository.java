package br.simulado.etec.tentativas.repository;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import br.simulado.etec.tentativas.model.Tentativa;
import jakarta.persistence.LockModeType;

/** O dono vai sempre NA consulta: tentativa de outro aluno é indistinguível da inexistente (D195). */
public interface TentativaRepository extends JpaRepository<Tentativa, Long> {

	@Query("select t from Tentativa t join fetch t.prova where t.publicId = :publicId and t.usuarioId = :usuarioId")
	Optional<Tentativa> buscarDoDono(@Param("publicId") UUID publicId, @Param("usuarioId") Long usuarioId);

	/** SELECT ... FOR UPDATE só da linha da tentativa (sem junção: não trava a prova nem o usuário). */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select t from Tentativa t where t.publicId = :publicId and t.usuarioId = :usuarioId")
	Optional<Tentativa> buscarDoDonoComTrava(@Param("publicId") UUID publicId, @Param("usuarioId") Long usuarioId);

	@Query("select t from Tentativa t where t.usuarioId = :usuarioId and t.prova.publicId = :provaId "
			+ "and t.status = br.simulado.etec.tentativas.model.StatusTentativa.EM_ANDAMENTO")
	Optional<Tentativa> buscarAberta(@Param("usuarioId") Long usuarioId, @Param("provaId") UUID provaId);

}
