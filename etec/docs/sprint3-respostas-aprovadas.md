# Sprint 3 (Tentativas): respostas aprovadas

Decisões do responsável para as dúvidas Q1 a Q23 do plano da Sprint 3. **Valem como decisão aprovada.** O contrato (`contrato-api-fase1.md`) cita este arquivo; o que cada fatia implementa ganha número (D...) na própria fatia.

D188 a D191 foram usadas na fatia 1; a numeração seguinte começa na D192. Migrations a partir da V12.

## Respostas

| Q | Resposta aprovada | Fatia | Onde virou decisão |
|---|---|---|---|
| Q1 | Não há rota nova de questões: a leitura do aluno é só o `questoes[]` de `GET /tentativas/{id}`, sem gabarito nem explicação (D75). | 1 e 2 | D188, D192 |
| Q2 | Resolvida na fatia 1: o aluno recebe um DTO próprio da prova. | 1 | D190 |
| Q3 | Resolvida na fatia 1: trocar as asserções que exigiam 403 do aluno em `/provas`, por causa da revogação da D154. | 1 | D189 |
| Q4 | Vale a seção 2: o ADMIN leva 403 em `/tentativas/**`. A permissão do ADMIN no stub de entitlements fica sem uso, documentada. | 2 | D192 |
| Q5 | Ordem do `POST /tentativas`: formato (400), prova inexistente ou não publicada (400), entitlement (403), já existe tentativa aberta (409). O teste das rotas premium passa a usar uma prova publicada. | 2 | D193 |
| Q6 | `VALIDACAO_FALHOU` com `campos[provaId]`. | 2 | D193 |
| Q7 | A ordem é de 1 a N sem buracos desde a D178 (corrigir o texto onde diz o contrário). Se, só por SQL, faltar uma versão publicada, o POST responde 500 com log de erro (invariante quebrada), com teste. | 2 | D194 |
| Q8 | A questão cujo subtópico foi desativado depois da publicação continua entrando em tentativas novas. | 2 | D194 |
| Q9 | `tempoRestanteSegundos` arredonda para baixo e nunca é negativo. | 2 | D196 |
| Q10 | A validação de forma (tipo, letra, não negativo) vem antes do 404; o teto de `tempoGastoMs`, depois do 404 e do 409. | 3 | D201 |
| Q11 | `TENTATIVA_NAO_ENCONTRADA` (404, também para tentativa de outro usuário); `QUESTAO_NAO_ENCONTRADA`; `TENTATIVA_ENCERRADA` (409, um só código, motivo `FINALIZADA` ou `EXPIRADA` em `detalhes`); `TENTATIVA_EM_ANDAMENTO` para pedir o resultado antes de finalizar. | 2 a 4 | D195 (fatia 2), D201 e D202 (fatia 3), D210 (fatia 4: o 409 do resultado) |
| Q12 | Vale o instante de chegada: o relógio é lido uma vez, no início do serviço, antes de esperar a trava. Ver a limitação abaixo. | 3 (o serviço já nasce assim na 2) | D202 e seção 11 do contrato; D206 (finalizar) |
| Q13 | A tolerância é a propriedade `app.tentativas.tolerancia-segundos`, padrão 3, de 0 a 30, com guarda nos testes dos arquivos reais. | 2 (antecipada) | D198 |
| Q14 | Reenviar a mesma resposta não grava nada (como o PUT de matéria, D62); resposta diferente: vale a última; `tempoGastoMs` menor que o salvo é aceito. | 3 | D203 |
| Q15 | Gabarito corrigido e publicado depois não recalcula nenhuma tentativa (o acerto é gravado pela versão do snapshot). Retificação e anulada (D22) resolvem isso depois. | 3 | D203; D208 e D209 (fatia 4: o resultado) |
| Q16 | A regra de nota deriva do programa da prova (ETEC), pela `ScoringStrategy`, sem coluna nova. | 2 (antecipada) | D198 |
| Q17 | O histórico é um resumo: id, provaId, título, status, início, prazo, fim, acertos, nota e total de questões. Sem questões. | 6 | D217 e D218 (fatia 6) |
| Q18 | `POST /tentativas` expira a tentativa aberta já vencida e cria a nova; `GET /tentativas/{id}` também expira a vencida; a listagem expira só as vencidas do próprio usuário, numa transação curta antes de listar. | 2 (POST e GET); 6 (listagem) | D198 (POST e GET), D219 (listagem, fatia 6) |
| Q19 | Eventos: iniciada, finalizada e expirada. Sem "abandonado". | 2 | D199 |
| Q20 | `DELETE /me` fica fora da Sprint 3 (junto com a migration da D92). O modelo só precisa permitir. | fora | — |
| Q21 | Testes de tempo: deslocar as datas da tentativa por SQL no MySQL real e provar as fronteiras de milissegundo no teste de serviço com relógio fixo. Sem contexto Spring novo. | 2 em diante | — |
| Q22 | A origem das questões está fora de escopo. | 1 | D188 |
| Q23 | `tempoGastoMs` null vale como omitido (mantém o salvo). | 3 | D200 |

## Correções do plano, aprovadas antes da fatia 2

1. Três migrations na fatia 2: V12 `tentativa`, V13 `tentativa_questao`, V14 `tentativa_evento`. A tabela de respostas fica para a V15, na fatia 3. (O plano numerava os eventos como V15, depois da tabela de respostas; o Flyway recusaria a V14 num banco já na V15.)
2. A fatia 2 já tem a expiração (um só método de encerramento, só o caminho `EXPIRADA`), a `ScoringStrategy` da ETEC (D147), a tolerância por propriedade e o evento "expirada", porque a Q18 manda o `POST` e o `GET` expirarem. Sem respostas salvas a nota é 0; a contagem de acertos fica provada em teste de unidade na fatia 2, e **a fatia 3 deve acrescentar o teste de integração dela**.

## Limitação aprovada para a Q12 (registrada na seção 11 do contrato na fatia 3)

"Vale o instante de chegada", mas quem encerra (um `GET`, um `POST` ou o job) pode ler o relógio depois e pegar a trava antes, expirando a tentativa enquanto uma resposta que chegou no prazo ainda espera. Essa resposta recebe 409. Registrar como **limitação**, sem folga extra no job; o 409 já traz o motivo `EXPIRADA` em `detalhes`.

## Divisão das fatias

1. Leitura de provas (feita).
2. Iniciar, snapshot e ler a tentativa, com a expiração ao ler e ao iniciar.
3. Salvar resposta, tempo e nota.
4. Finalizar e resultado (feita: D206 a D210).
5. Job de expiração (feita: D211 a D215).
6. Histórico (feita: D216 a D220).

## Esclarecimentos de registro (fatia 5)

Respostas do responsável gravadas para que PAREM de voltar como dúvida. Não são decisões novas; estão também no contrato, seção 10.

1. **Finalizar atrasado** = 200 com `EXPIRADA`, como manda o contrato (D31, D50, D52). Não há 409 no finalizar.
2. **`finalizadaEm` da FINALIZADA** = o instante de chegada do pedido; pode passar do `prazoEm` em até a tolerância.
3. **D197, caso do 503** (o índice recusa o POST e a vencedora já não está aberta quando é relida): **aprovado**, com `Retry-After: 5`, como toda espera de trava (D176).
4. **HEAD também expira** a tentativa vencida: GET e HEAD da tentativa e do resultado podem gravar a expiração. **Mantido.**
5. **404 de questão não expira** a tentativa vencida (D201). **Confirmado.**
6. **Frase da seção 11:** entre respostas simultâneas à mesma questão vale a que pega a trava por último. **Mantida.**

Os pedidos desta fatia (V16, job, limitação da Q12 para o job) viraram D211 a D215.
