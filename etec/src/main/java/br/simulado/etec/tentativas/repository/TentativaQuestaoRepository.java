package br.simulado.etec.tentativas.repository;

import java.util.Collection;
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

	/**
	 * O total de questões e os acertos de VÁRIAS tentativas numa consulta só (D218): uma linha por tentativa, sem uma consulta por
	 * item. O acerto é o gravado ao salvar, pela versão do snapshot (Q15), e a questão sem resposta não conta como acerto.
	 */
	@Query("select new br.simulado.etec.tentativas.repository.ContagemDaTentativa(tq.tentativa.id, count(tq), "
			+ "coalesce(sum(case when r.acertou = true then 1L else 0L end), 0L)) from TentativaQuestao tq "
			+ "left join Resposta r on r.questao = tq where tq.tentativa.id in :ids group by tq.tentativa.id")
	List<ContagemDaTentativa> contarDasTentativas(@Param("ids") Collection<Long> ids);

	/** A linha do snapshot da questão dada. Questão que não é desta tentativa não vem (404, D53). */
	@Query("select tq from TentativaQuestao tq join tq.versao v join v.questao q where tq.tentativa = :tentativa "
			+ "and q.publicId = :questaoId")
	Optional<TentativaQuestao> buscarDaQuestao(@Param("tentativa") Tentativa tentativa, @Param("questaoId") UUID questaoId);

}
