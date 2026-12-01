package br.simulado.etec.tentativas.model;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import br.simulado.etec.catalogo.model.Prova;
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

/**
 * Uma tentativa de um aluno numa prova (contrato, seção 6). O {@code id} é interno; o recurso é exposto por {@code publicId}. O
 * dono é guardado pela chave interna do usuário, sem relação JPA (usuários é outro domínio). iniciadaEm e prazoEm são do servidor
 * e nunca mudam. A coluna gerada {@code em_andamento}, do índice único de uma aberta por aluno e prova (D197), existe só no banco.
 */
@Entity
@EntityListeners(AuditingEntityListener.class)
@Table(name = "tentativa")
public class Tentativa {

	/** O índice único de uma tentativa em andamento por aluno e prova (D4, D197). */
	public static final String UK_ABERTA = "uk_tentativa_aberta";

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "id")
	private Long id;

	@Column(name = "public_id", nullable = false, updatable = false, unique = true)
	private UUID publicId;

	@Column(name = "usuario_id", nullable = false, updatable = false)
	private Long usuarioId;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "prova_id", nullable = false, updatable = false)
	private Prova prova;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 20)
	private StatusTentativa status;

	@Column(name = "iniciada_em", nullable = false, updatable = false)
	private Instant iniciadaEm;

	@Column(name = "prazo_em", nullable = false, updatable = false)
	private Instant prazoEm;

	@Column(name = "finalizada_em")
	private Instant finalizadaEm;

	@Column(name = "nota")
	private Integer nota;

	@CreatedDate
	@Column(name = "criado_em", nullable = false, updatable = false)
	private Instant criadoEm;

	@LastModifiedDate
	@Column(name = "atualizado_em", nullable = false)
	private Instant atualizadoEm;

	protected Tentativa() {
		// exigido pelo JPA
	}

	public Tentativa(Long usuarioId, Prova prova, Instant iniciadaEm, Instant prazoEm) {
		this.publicId = UUID.randomUUID();
		this.usuarioId = Objects.requireNonNull(usuarioId, "usuarioId");
		this.prova = Objects.requireNonNull(prova, "prova");
		this.status = StatusTentativa.EM_ANDAMENTO;
		this.iniciadaEm = Objects.requireNonNull(iniciadaEm, "iniciadaEm");
		this.prazoEm = Objects.requireNonNull(prazoEm, "prazoEm");
	}

	public boolean emAndamento() {
		return status == StatusTentativa.EM_ANDAMENTO;
	}

	/** Passa a EXPIRADA, com finalizadaEm e nota juntos, como os CHECKs exigem. Quem chama é o encerramento, com a linha travada. */
	public void expirar(Instant momentoDoFim, int notaFinal) {
		encerrar(StatusTentativa.EXPIRADA, momentoDoFim, notaFinal);
	}

	/** Passa a FINALIZADA, pelo aluno (D206). Mesmas regras: só a em andamento, com finalizadaEm e nota juntos. */
	public void finalizar(Instant momentoDoFim, int notaFinal) {
		encerrar(StatusTentativa.FINALIZADA, momentoDoFim, notaFinal);
	}

	private void encerrar(StatusTentativa novoStatus, Instant momentoDoFim, int notaFinal) {
		if (!emAndamento()) {
			throw new IllegalStateException("Só uma tentativa em andamento pode ser encerrada.");
		}
		this.status = novoStatus;
		this.finalizadaEm = Objects.requireNonNull(momentoDoFim, "momentoDoFim");
		this.nota = notaFinal;
	}

	public Long getId() {
		return id;
	}

	public UUID getPublicId() {
		return publicId;
	}

	public Long getUsuarioId() {
		return usuarioId;
	}

	public Prova getProva() {
		return prova;
	}

	public StatusTentativa getStatus() {
		return status;
	}

	public Instant getIniciadaEm() {
		return iniciadaEm;
	}

	public Instant getPrazoEm() {
		return prazoEm;
	}

	public Instant getFinalizadaEm() {
		return finalizadaEm;
	}

	public Integer getNota() {
		return nota;
	}

}
