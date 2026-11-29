package br.simulado.etec.tentativas.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import br.simulado.etec.tentativas.model.TentativaEvento;

public interface TentativaEventoRepository extends JpaRepository<TentativaEvento, Long> {

}
