package br.simulado.etec.tentativas.model;

import java.time.Instant;
import java.util.Objects;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import br.simulado.etec.catalogo.model.QuestaoVersao;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Uma questão do snapshot de uma tentativa (D194): aponta para a VERSÃO que estava publicada no início, e nunca muda. O conteúdo
 * da versão é carregado pelo serviço do catálogo, a partir do id.
 */
@Entity
@EntityListeners(AuditingEntityListener.class)
@Table(name = "tentativa_questao", uniqueConstraints = {
		@UniqueConstraint(name = "uk_tentativa_questao_ordem", columnNames = { "tentativa_id", "ordem" }),
		@UniqueConstraint(name = "uk_tentativa_questao_versao", columnNames = { "tentativa_id", "questao_versao_id" }) })
public class TentativaQuestao {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "id")
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "tentativa_id", nullable = false, updatable = false)
	private Tentativa tentativa;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "questao_versao_id", nullable = false, updatable = false)
	private QuestaoVersao versao;

	@JdbcTypeCode(SqlTypes.SMALLINT)
	@Column(name = "ordem", nullable = false, updatable = false)
	private int ordem;

	@CreatedDate
	@Column(name = "criado_em", nullable = false, updatable = false)
	private Instant criadoEm;

	@LastModifiedDate
	@Column(name = "atualizado_em", nullable = false)
	private Instant atualizadoEm;

	protected TentativaQuestao() {
		// exigido pelo JPA
	}

	public TentativaQuestao(Tentativa tentativa, QuestaoVersao versao, int ordem) {
		this.tentativa = Objects.requireNonNull(tentativa, "tentativa");
		this.versao = Objects.requireNonNull(versao, "versao");
		this.ordem = ordem;
	}

	public Long getId() {
		return id;
	}

	public QuestaoVersao getVersao() {
		return versao;
	}

	public int getOrdem() {
		return ordem;
	}

}
