# Refresh com janela: respostas aprovadas

Decisões do responsável para as dúvidas do plano da janela de reaproveitamento do refresh token (`plano-refresh-janela.md`, nesta pasta). **Valem como decisão aprovada e substituem as recomendações do plano onde diferirem.** O contrato (`contrato-api-fase1.md`) aponta para este arquivo; as decisões numeradas (D226 em diante) e o texto das seções 3 e 11 entram na etapa do contrato.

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

## Etapas

| Etapa | O que | Estado |
|---|---|---|
| 0 | Estas respostas e a cópia do plano corrigido no repositório; nota curta no contrato | feita |
| 1 | Migration V17, entidade, repositório (métodos novos, sem uso), propriedade com validação e teste de configuração, teste da migration | feita |
| 2 a 5 | Lógica da rotação e do reaproveitamento, unitários, integração com o relógio de teste, concorrência no MySQL real | depois da revisão |
| 6 | Contrato (decisões D226 em diante, seções 3 e 11), OpenAPI e instantâneo, Postman, `memoria.md` | depois |

## Como o Q10 foi implementado na migration

Escolhido um **valor novo no motivo de revogação**, `REAPROVEITAMENTO`, e não uma coluna própria. A comparação das duas formas, com o `CHECK` da V5, está no relatório da etapa 1 e na migration `V17`.
