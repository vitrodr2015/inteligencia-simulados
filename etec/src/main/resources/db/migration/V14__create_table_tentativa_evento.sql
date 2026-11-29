-- Eventos da tentativa (Sprint 3, fatia 2; D199): iniciada, finalizada e expirada; não existe "abandonado". FINALIZADA já entra
-- no CHECK, para a fatia que encerra pelo aluno não precisar de migration só por isso. O índice único por tentativa e tipo impede
-- dois eventos iguais mesmo com defeito no código.
CREATE TABLE tentativa_evento (
    id            BIGINT      NOT NULL AUTO_INCREMENT,
    tentativa_id  BIGINT      NOT NULL,
    tipo          VARCHAR(20) NOT NULL,
    ocorrido_em   DATETIME(3) NOT NULL,
    criado_em     DATETIME(3) NOT NULL,
    atualizado_em DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_tentativa_evento_tipo UNIQUE (tentativa_id, tipo),
    CONSTRAINT fk_tentativa_evento_tentativa FOREIGN KEY (tentativa_id) REFERENCES tentativa (id) ON DELETE RESTRICT,
    CONSTRAINT ck_tentativa_evento_tipo CHECK (tipo COLLATE utf8mb4_bin IN ('INICIADA', 'FINALIZADA', 'EXPIRADA'))
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;
