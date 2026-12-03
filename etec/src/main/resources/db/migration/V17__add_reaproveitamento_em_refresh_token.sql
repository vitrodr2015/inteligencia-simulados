-- Janela de reaproveitamento do refresh token (respostas aprovadas Q1 a Q10, refresh-janela-respostas-aprovadas.md). ADITIVA:
-- nenhuma linha existente muda; as linhas anteriores à V17 ficam com as duas colunas novas nulas e, por isso, NÃO qualificam
-- para o reaproveitamento (Q7). Continua guardando só jti, nunca o token (D133).
--
--   substituido_por_jti  o jti do sucessor direto desta linha: preenchido quando a linha é revogada por ROTACAO (aponta o filho
--                        que a rotação criou) ou por REAPROVEITAMENTO (aponta o par novo que o substituiu).
--   reaproveitado_em     quando esta linha, já rotacionada, teve o seu UM reaproveitamento concedido (Q3). Só uma linha ROTACAO
--                        tem isso (CHECK abaixo); também é o registro persistente do evento (Q6), sem tabela nova.
--   motivo REAPROVEITAMENTO (Q10)  o motivo do filho que um reaproveitamento substituiu: esse token NÃO é elegível a novo
--                        reaproveitamento, e apresentá-lo é REUSO (D134).
ALTER TABLE refresh_token
    ADD COLUMN substituido_por_jti BINARY(16) NULL,
    ADD COLUMN reaproveitado_em    DATETIME(3) NULL;

-- Amplia a lista de motivos (o CHECK da V5 era uma lista fechada). Toda linha existente tem NULL ou um dos cinco valores antigos,
-- então o CHECK novo, que só acrescenta um valor, vale para todas elas.
ALTER TABLE refresh_token DROP CHECK ck_refresh_token_motivo;

ALTER TABLE refresh_token
    ADD CONSTRAINT ck_refresh_token_motivo CHECK (motivo_revogacao IS NULL
        OR motivo_revogacao IN ('ROTACAO', 'LOGOUT', 'REUSO', 'TROCA_SENHA', 'EXCLUSAO', 'REAPROVEITAMENTO')),
    -- O IS NOT NULL é necessário: com motivo_revogacao NULL (linha ativa) a comparação dá "desconhecido", e o CHECK do MySQL
    -- só recusa o resultado FALSO, então sem ele uma linha ATIVA com reaproveitado_em passaria.
    ADD CONSTRAINT ck_refresh_token_reaproveitado CHECK (reaproveitado_em IS NULL
        OR (motivo_revogacao IS NOT NULL AND motivo_revogacao = 'ROTACAO')),
    -- Rede de segurança (Q12): um sucessor só existe em linha JÁ revogada (a lógica grava os dois no mesmo UPDATE). NÃO restringe o
    -- motivo: a revogação em massa (logout, troca de senha, exclusão, reuso) só toca linhas ativas e nunca reescreve motivo. Escrito
    -- sem NULL ambíguo: com substituido_por_jti NULL a primeira parte é verdadeira; com valor, só passa se revogado_em NÃO é NULL.
    ADD CONSTRAINT ck_refresh_token_sucessor CHECK (substituido_por_jti IS NULL OR revogado_em IS NOT NULL);
