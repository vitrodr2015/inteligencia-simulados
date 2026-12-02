-- Evento de encerramento ÚNICO por tentativa, garantido pelo banco (Sprint 3, fatia 5; D211).
--
-- Até a V15, o índice único (tentativa_id, tipo) impedia dois "finalizada" ou dois "expirada", mas nada impedia um "finalizada" E um
-- "expirada" na mesma tentativa: só a trava da tentativa segurava isso. A coluna GERADA encerramento vale 1 para FINALIZADA e
-- EXPIRADA e NULL para os demais tipos (NULL não conflita num índice único, então INICIADA continua livre), e o índice único junto
-- de tentativa_id deixa um só encerramento por tentativa, em qualquer cruzamento de tipos. É o mesmo padrão de em_andamento
-- (V12) e de rascunho_aberto (V10). A coluna gerada não é mapeada na entidade.
--
-- ATENÇÃO NO PRIMEIRO DEPLOY: esta migration FALHA se já existir tentativa com dois eventos de encerramento (nenhuma é esperada:
-- só o EncerramentoDeTentativa grava esses eventos, uma vez por tentativa, sob a trava). Para conferir ANTES de aplicar:
--
--   SELECT tentativa_id, COUNT(*) FROM tentativa_evento
--    WHERE tipo IN ('FINALIZADA', 'EXPIRADA') GROUP BY tentativa_id HAVING COUNT(*) > 1;
--
-- Linha nenhuma = pode aplicar. Se aparecer alguma, decida caso a caso qual evento vale (o que bate com o status da tentativa)
-- e apague o outro ANTES, sem editar esta migration.
--
-- O job de expiração (D213) usa o índice (status, prazo_em) que a V12 já criou: não precisa de índice novo.
ALTER TABLE tentativa_evento
    ADD COLUMN encerramento TINYINT GENERATED ALWAYS AS (CASE WHEN tipo COLLATE utf8mb4_bin IN ('FINALIZADA', 'EXPIRADA') THEN 1 ELSE NULL END) STORED,
    ADD CONSTRAINT uk_tentativa_evento_encerramento UNIQUE (tentativa_id, encerramento);
