-- O SNAPSHOT da tentativa (Sprint 3, fatia 2; D194). Cada linha aponta para a VERSÃO da questão que estava publicada quando a
-- tentativa começou (questao_versao.id, D183): publicar uma versão nova depois não muda a tentativa. Versão publicada ou
-- arquivada nunca é alterada nem apagada pela aplicação, e a chave estrangeira RESTRICT garante no banco que ela não some.
-- A ordem é o numero da questão na prova.
CREATE TABLE tentativa_questao (
    id                BIGINT      NOT NULL AUTO_INCREMENT,
    tentativa_id      BIGINT      NOT NULL,
    questao_versao_id BIGINT      NOT NULL,
    ordem             SMALLINT    NOT NULL,
    criado_em         DATETIME(3) NOT NULL,
    atualizado_em     DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_tentativa_questao_ordem UNIQUE (tentativa_id, ordem),
    CONSTRAINT uk_tentativa_questao_versao UNIQUE (tentativa_id, questao_versao_id),
    CONSTRAINT fk_tentativa_questao_tentativa FOREIGN KEY (tentativa_id) REFERENCES tentativa (id) ON DELETE RESTRICT,
    CONSTRAINT fk_tentativa_questao_versao FOREIGN KEY (questao_versao_id) REFERENCES questao_versao (id) ON DELETE RESTRICT,
    CONSTRAINT ck_tentativa_questao_ordem CHECK (ordem BETWEEN 1 AND 300)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

CREATE INDEX idx_tentativa_questao_versao ON tentativa_questao (questao_versao_id);
