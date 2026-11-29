package br.simulado.etec.tentativas.model;

import java.time.Instant;
import java.util.Objects;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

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
 * A resposta salva de uma questão do snapshot (D203). No máximo uma por questão. {@code acertou} é decidido na gravação, pelo
 * gabarito da versão do snapshot, e nunca sai pela API antes do resultado.
 */
@Entity
@EntityListeners(AuditingEntityListener.class)
@Table(name = "resposta", uniqueConstraints = @UniqueConstraint(name = "uk_resposta_tentativa_questao",
		columnNames = "tentativa_questao_id"))
public class Resposta {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "id")
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "tentativa_questao_id", nullable = false, updatable = false)
	private TentativaQuestao questao;

	@JdbcTypeCode(SqlTypes.CHAR)
	@Column(name = "alternativa", length = 1)
	private String alternativa;

	@Column(name = "acertou", nullable = false)
	private boolean acertou;

	@Column(name = "tempo_gasto_ms")
	private Long tempoGastoMs;

	@Column(name = "respondida_em", nullable = false)
	private Instant respondidaEm;

	@CreatedDate
	@Column(name = "criado_em", nullable = false, updatable = false)
	private Instant criadoEm;

	@LastModifiedDate
	@Column(name = "atualizado_em", nullable = false)
	private Instant atualizadoEm;

	protected Resposta() {
		// exigido pelo JPA
	}

	/** A primeira resposta salva de uma questão. */
	public Resposta(TentativaQuestao questao, String alternativa, boolean acertou, Long tempoGastoMs, Instant momento) {
		this.questao = Objects.requireNonNull(questao, "questao");
		this.alternativa = alternativa;
		this.acertou = acertou;
		this.tempoGastoMs = tempoGastoMs;
		this.respondidaEm = Objects.requireNonNull(momento, "momento");
	}

	/**
	 * Vale a última (D96). Tempo nulo (omitido) mantém o salvo (D30). Sem mudança de alternativa nem de tempo, NADA muda, nem
	 * respondidaEm (Q14), e o JPA não grava a linha.
	 */
	public void registrar(String novaAlternativa, boolean novoAcerto, Long novoTempo, Instant momento) {
		Long tempo = novoTempo != null ? novoTempo : tempoGastoMs;
		if (Objects.equals(alternativa, novaAlternativa) && Objects.equals(tempoGastoMs, tempo)) {
			return;
		}
		this.alternativa = novaAlternativa;
		this.acertou = novoAcerto;
		this.tempoGastoMs = tempo;
		this.respondidaEm = Objects.requireNonNull(momento, "momento");
	}

	public TentativaQuestao getQuestao() {
		return questao;
	}

	public String getAlternativa() {
		return alternativa;
	}

	public boolean isAcertou() {
		return acertou;
	}

	public Long getTempoGastoMs() {
		return tempoGastoMs;
	}

	public Instant getRespondidaEm() {
		return respondidaEm;
	}

}
