package br.simulado.etec.tentativas.model;

import java.time.Instant;
import java.util.Objects;

import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Um acontecimento da tentativa (D199). No máximo um por tipo em cada tentativa e, desde a V16 (D211), um SÓ de encerramento
 * (FINALIZADA ou EXPIRADA), em qualquer cruzamento de tipos.
 */
@Entity
@EntityListeners(AuditingEntityListener.class)
@Table(name = "tentativa_evento", uniqueConstraints = @UniqueConstraint(name = "uk_tentativa_evento_tipo",
		columnNames = { "tentativa_id", "tipo" }))
public class TentativaEvento {

	/** O índice único de um evento de cada tipo por tentativa. */
	public static final String UK_TIPO = "uk_tentativa_evento_tipo";

	/**
	 * O índice único do encerramento (V16): a coluna gerada encerramento vale 1 para FINALIZADA e EXPIRADA. Uma violação pode citar este
	 * ou o {@link #UK_TIPO}, conforme o cruzamento de tipos (e, no mesmo tipo, qualquer um dos dois): quem trata a recusa reconhece os
	 * dois.
	 */
	public static final String UK_ENCERRAMENTO = "uk_tentativa_evento_encerramento";

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "id")
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "tentativa_id", nullable = false, updatable = false)
	private Tentativa tentativa;

	@Enumerated(EnumType.STRING)
	@Column(name = "tipo", nullable = false, updatable = false, length = 20)
	private TipoDeEvento tipo;

	@Column(name = "ocorrido_em", nullable = false, updatable = false)
	private Instant ocorridoEm;

	@CreatedDate
	@Column(name = "criado_em", nullable = false, updatable = false)
	private Instant criadoEm;

	@LastModifiedDate
	@Column(name = "atualizado_em", nullable = false)
	private Instant atualizadoEm;

	protected TentativaEvento() {
		// exigido pelo JPA
	}

	public TentativaEvento(Tentativa tentativa, TipoDeEvento tipo, Instant ocorridoEm) {
		this.tentativa = Objects.requireNonNull(tentativa, "tentativa");
		this.tipo = Objects.requireNonNull(tipo, "tipo");
		this.ocorridoEm = Objects.requireNonNull(ocorridoEm, "ocorridoEm");
	}

	public TipoDeEvento getTipo() {
		return tipo;
	}

	public Instant getOcorridoEm() {
		return ocorridoEm;
	}

}
