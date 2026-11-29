-- Tentativa (Sprint 3, fatia 2; D192 a D198). O aluno inicia uma tentativa numa prova publicada; iniciada_em e prazo_em são do
-- servidor (o cliente nunca decide). finalizada_em e nota ficam nulos enquanto a tentativa está em andamento.
--
-- "Uma tentativa em andamento por aluno e prova" (D4, D197): a coluna GERADA em_andamento vale 1 em andamento e NULL nos demais
-- estados, com índice único junto de usuario_id e prova_id. NULL não conflita num índice único, então o aluno pode ter quantas
-- tentativas encerradas quiser da mesma prova (D31). É o mesmo padrão do rascunho_aberto de questao_versao. A coluna gerada não é
-- mapeada na entidade.
--
-- A tentativa guarda só usuario_id: anonimizar o usuário (D9) basta para ela ficar sem identificação.
CREATE TABLE tentativa (
    id            BIGINT      NOT NULL AUTO_INCREMENT,
    public_id     BINARY(16)  NOT NULL,
    usuario_id    BIGINT      NOT NULL,
    prova_id      BIGINT      NOT NULL,
    status        VARCHAR(20) NOT NULL,
    iniciada_em   DATETIME(3) NOT NULL,
    prazo_em      DATETIME(3) NOT NULL,
    finalizada_em DATETIME(3) NULL,
    nota          INT         NULL,
    criado_em     DATETIME(3) NOT NULL,
    atualizado_em DATETIME(3) NOT NULL,
    em_andamento  TINYINT GENERATED ALWAYS AS (CASE WHEN status COLLATE utf8mb4_bin = 'EM_ANDAMENTO' THEN 1 ELSE NULL END) STORED,
    PRIMARY KEY (id),
    CONSTRAINT uk_tentativa_public_id UNIQUE (public_id),
    CONSTRAINT uk_tentativa_aberta UNIQUE (usuario_id, prova_id, em_andamento),
    CONSTRAINT fk_tentativa_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE RESTRICT,
    CONSTRAINT fk_tentativa_prova FOREIGN KEY (prova_id) REFERENCES prova (id) ON DELETE RESTRICT,
    CONSTRAINT ck_tentativa_status CHECK (status COLLATE utf8mb4_bin IN ('EM_ANDAMENTO', 'FINALIZADA', 'EXPIRADA')),
    CONSTRAINT ck_tentativa_prazo CHECK (prazo_em > iniciada_em),
    CONSTRAINT ck_tentativa_finalizada_em CHECK ((status COLLATE utf8mb4_bin = 'EM_ANDAMENTO') = (finalizada_em IS NULL)),
    CONSTRAINT ck_tentativa_nota_preenchida CHECK ((status COLLATE utf8mb4_bin = 'EM_ANDAMENTO') = (nota IS NULL)),
    CONSTRAINT ck_tentativa_nota CHECK (nota >= 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- O histórico do aluno (fatia 6), a varredura das vencidas (fatia 5) e a chave estrangeira da prova.
CREATE INDEX idx_tentativa_usuario_inicio ON tentativa (usuario_id, iniciada_em, id);

CREATE INDEX idx_tentativa_status_prazo ON tentativa (status, prazo_em);

CREATE INDEX idx_tentativa_prova ON tentativa (prova_id);
