package br.simulado.etec.tentativas.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.model.TentativaQuestao;

public interface TentativaQuestaoRepository extends JpaRepository<TentativaQuestao, Long> {

	/** O snapshot na ordem das questões; o conteúdo de cada versão vem do serviço do catálogo, pelo id. */
	@Query("select tq from TentativaQuestao tq where tq.tentativa = :tentativa order by tq.ordem")
	List<TentativaQuestao> buscarSnapshot(@Param("tentativa") Tentativa tentativa);

	long countByTentativa(Tentativa tentativa);

	/** A linha do snapshot da questão dada. Questão que não é desta tentativa não vem (404, D53). */
	@Query("select tq from TentativaQuestao tq join tq.versao v join v.questao q where tq.tentativa = :tentativa "
			+ "and q.publicId = :questaoId")
	Optional<TentativaQuestao> buscarDaQuestao(@Param("tentativa") Tentativa tentativa, @Param("questaoId") UUID questaoId);

}
