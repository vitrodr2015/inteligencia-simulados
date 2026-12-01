-- Respostas da tentativa (Sprint 3, fatia 3; D203). Cada linha é a resposta salva de UMA questão do snapshot: a questão e a versão
-- vêm de tentativa_questao (que aponta para questao_versao.id). O índice único por tentativa_questao_id é o que faz salvar de novo
-- ALTERAR a linha em vez de criar outra, mesmo com defeito no código.
--
-- alternativa nula = deixada em branco de propósito (D97). acertou é gravado na hora de salvar, conferido com o gabarito da versão
-- do snapshot (D15 das respostas aprovadas, Q15): publicar um gabarito corrigido depois não recalcula nada. tempo_gasto_ms é o
-- total acumulado da questão, informado pelo cliente; nulo = nunca informado. O teto (a duração da prova) depende da prova e fica
-- no serviço. respondida_em é o instante de chegada do pedido que gravou o valor atual.
CREATE TABLE resposta (
    id                   BIGINT      NOT NULL AUTO_INCREMENT,
    tentativa_questao_id BIGINT      NOT NULL,
    alternativa          CHAR(1)     NULL,
    acertou              BOOLEAN     NOT NULL,
    tempo_gasto_ms       BIGINT      NULL,
    respondida_em        DATETIME(3) NOT NULL,
    criado_em            DATETIME(3) NOT NULL,
    atualizado_em        DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_resposta_tentativa_questao UNIQUE (tentativa_questao_id),
    CONSTRAINT fk_resposta_tentativa_questao FOREIGN KEY (tentativa_questao_id) REFERENCES tentativa_questao (id) ON DELETE RESTRICT,
    CONSTRAINT ck_resposta_alternativa CHECK (alternativa COLLATE utf8mb4_bin IN ('A', 'B', 'C', 'D', 'E')),
    CONSTRAINT ck_resposta_em_branco CHECK (alternativa IS NOT NULL OR acertou = FALSE),
    CONSTRAINT ck_resposta_tempo CHECK (tempo_gasto_ms >= 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;
