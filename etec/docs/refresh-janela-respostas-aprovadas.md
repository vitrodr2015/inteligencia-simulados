# Refresh com janela: respostas aprovadas

Decisões do responsável para as dúvidas do plano da janela de reaproveitamento do refresh token (`plano-refresh-janela.md`, nesta pasta). **Valem como decisão aprovada e substituem as recomendações do plano onde diferirem.** O contrato (`contrato-api-fase1.md`) aponta para este arquivo; as decisões numeradas são a D226 a D233 do contrato, e o texto das seções 3 e 11 já foi atualizado.

Mudança de segurança: o trabalho segue em etapas, com parada depois de cada bloco (etapas 0 e 1 primeiro).

## Respostas

- **Q1 Desenho (A):** o reuso dentro da janela devolve um **PAR NOVO, filho do mesmo**; o sucessor anterior é revogado (um só filho vivo).
- **Q2** Janela de 30 s, propriedade `app.sessoes.janela-de-reaproveitamento` (`Duration`), `PT0S` desliga, teto de 2 min validado na subida (falha cedo com mensagem clara).
- **Q3** Um reaproveitamento por token.
- **Q4** `PT0S` no contexto de teste compartilhado; contextos dedicados ligam a janela; teste de configuração confere `PT30S` no `application.yml` principal. Os dois testes existentes (`deve_dar_401_no_refresh_ja_usado` e o dos dois refresh simultâneos) seguem como estão, provando a D134 pura com a janela desligada. Nenhum teste removido ou enfraquecido; o comportamento novo ganha testes novos.
- **Q5** Manter a condição "sucessor ainda não usado".
- **Q6** Log `INFO` por reaproveitamento e `WARN` por REUSO (motivo: janela vencida, já reaproveitado, filho já usado, token já substituído por reaproveitamento), sem jti, token nem e-mail; mais `reaproveitado_em` na tabela; sem tabela de eventos nesta fatia.
- **Q7** Linhas anteriores à V17 (sem sucessor) não qualificam.
- **Q8** A regra do front (não repetir um refresh de resultado desconhecido depois de `janela - margem`, cerca de 20 s contados do primeiro envio; depois disso ir ao login SEM reapresentar o token) fica registrada para a fatia 2 do front; a coleção Postman `auth` ganha casos novos (app em `PT3S` só para "depois da janela"), mas isso é etapa posterior.
- **Q9** Prioridade: esta fatia (0b) vem ANTES da fatia 1 do front, para o `etec/docs/openapi.json` já nascer final.
- **Q10 (ajuste novo, muda a migration):** um token revogado POR UM REAPROVEITAMENTO (o T1 que foi substituído por T2) NÃO é elegível a reaproveitamento. Apresentá-lo é REUSO (D134, revoga tudo). Motivo: sem isso atacante e legítimo se alternam, cada um reaproveitando o token revogado do outro dentro de 30 s, e a corrida deixa de ser detectável, contra o que o item C3 do plano afirmava. Custo aceito: duas abas sem coordenação, em que a aba que segurava T1 volta depois, caem em REUSO (o front serializa com Web Locks). O item C3 e a tabela B3 do plano foram corrigidos (nova linha: revogado por reaproveitamento, mesmo dentro da janela, é REUSO).
- **Q11 (confirma o Q10):** o Q10 fica como **valor novo de motivo, `REAPROVEITAMENTO`**, e não como coluna própria; a V17 segue essa versão.
- **Q12 (CHECK de rede de segurança na V17):** `ck_refresh_token_sucessor CHECK (substituido_por_jti IS NULL OR revogado_em IS NOT NULL)`: sucessor só em linha revogada, com a semântica de NULL explícita (o MySQL só recusa o resultado FALSO). NÃO restringe o motivo. Conferido no código antes de aplicar: a revogação em massa (`revogarTodosDoUsuario`, usada por reuso, troca de senha e exclusão) e as revogações unitárias só tocam linhas com `revogado_em IS NULL` e nunca reescrevem o motivo de linha já revogada; o CHECK não vira erro 500. A V17 ainda não saiu da branch, então foi editada.
- **Q13 (REUSO):** passa a valer quando o token apresentado foi revogado por ROTAÇÃO ou REAPROVEITAMENTO e a regra de reaproveitamento não o salva (`foiRotacionado` considera os dois motivos). Revogado por LOGOUT, TROCA_SENHA, REUSO ou EXCLUSAO continua só 401; revogado por ROTAÇÃO dentro da janela cujo sucessor foi encerrado de propósito (logout, troca de senha, reuso, exclusão) também é só 401, sem revogação em massa.

- **Q14** O par gerado antes da rotação normal e não persistido pode ser reaproveitado como T2 (nunca foi emitido nem persistido; sem custo extra de assinatura). Mantém.
- **Q15** Casos de borda fail-closed (sucessor ainda ativo sem reaproveitamento concedido; sucessor ausente na tabela) = REUSO, como a D134 fazia. O WARN novo "sem janela aplicável" (PT0S ou linha anterior à V17) fica.
- **Q16** O rollback sem exceção (setRollbackOnly) fica, com uma condição: uma sabotagem que remova o setRollbackOnly deve derrubar o teste de integração CERTO (o que prova o reaproveitado_em de T0 voltando a nulo quando o sucessor foi revogado por logout).
- **Q17** Cenário C da concorrência (reaproveitamento contra logout de T1): mais rodadas (por exemplo 100) com atraso aleatório limitado (de 0 a poucos ms) no logout, para exercitar melhor o ramo em que o reaproveitamento ganha. O teste CONTA os dois desfechos e os relata, mas NÃO exige que os dois ocorram (evita teste instável); as invariantes no banco valem em TODA rodada.

## Etapas

| Etapa | O que | Estado |
|---|---|---|
| 0 | Estas respostas e a cópia do plano corrigido no repositório; nota curta no contrato | feita |
| 1 | Migration V17, entidade, repositório (métodos novos, sem uso), propriedade com validação e teste de configuração, teste da migration | feita |
| 1b | V17 ganha o CHECK do sucessor (Q12) | feita |
| 2 a 5 | Lógica da rotação e do reaproveitamento, unitários, integração com o relógio de teste, concorrência no MySQL real | feitas (PR #54, ainda draft), aguardam revisão |
| 6 | Contrato (D226 a D233, seções 3 e 11), OpenAPI e instantâneo, Postman, sabotagens, `memoria.md` | feita (PR #54) |

## Como o Q10 foi implementado na migration

Escolhido um **valor novo no motivo de revogação**, `REAPROVEITAMENTO`, e não uma coluna própria. A comparação das duas formas, com o `CHECK` da V5, está no relatório da etapa 1 e na migration `V17`.
