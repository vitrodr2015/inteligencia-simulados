package br.simulado.etec.tentativas.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import br.simulado.etec.tentativas.model.Resposta;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.model.TentativaQuestao;

public interface RespostaRepository extends JpaRepository<Resposta, Long> {

	Optional<Resposta> findByQuestao(TentativaQuestao questao);

	/** As respostas salvas da tentativa, na ordem das questões. */
	@Query("select r from Resposta r join fetch r.questao q where q.tentativa = :tentativa order by q.ordem")
	List<Resposta> buscarDaTentativa(@Param("tentativa") Tentativa tentativa);

}
