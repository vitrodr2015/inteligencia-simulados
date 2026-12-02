# Verificação real da API (Sprint 3)

Data: 2026-12-02. Base: `develop` em `18068a5` (as fatias 1 a 6 da Sprint 3 e as chores já mescladas).

Até aqui, o que a suíte prova roda em testes de integração. Esta verificação sobe **a aplicação de verdade**, contra um MySQL de verdade, e roda **todas as coleções do Postman** contra ela, mais as verificações que só a aplicação real mostra (Swagger, CORS, `/actuator`, negar por padrão, limite de tentativas, o job de expiração). Não roda a suíte completa: nada de código Java mudou. Este arquivo não tem segredo, token, senha nem e-mail real.

## Ambiente

| Item | Versão |
|---|---|
| Aplicação | Spring Boot 4.2.0, Java 25.0.4.1 (jar empacotado, sem rodar testes) |
| Banco | MySQL 8.4.11 num contêiner Docker descartável (Docker 29.8.1), com volume próprio |
| Runner | newman 6.2.3 (`npx`), Node 26.13.1 |
| Migrations | V1 a V16 aplicadas, todas com sucesso (`flyway_schema_history`: 16 linhas, `success` em todas) |
| Configuração | limites reais do `application.yml` (nada afrouxado); `CORS_ALLOWED_ORIGINS=https://app.exemplo.invalid`; `SWAGGER_ENABLED=true`; `app.tentativas.expiracao.intervalo=PT10S` (só para o passo do job) |

**Como foi montado, sem segredo:** a senha do banco, o `JWT_SECRET`, o e-mail e a senha do administrador (e-mail de domínio inexistente, `.invalid`) foram **gerados aleatoriamente na memória** de um processo supervisor e passados só por variável de ambiente aos processos filhos (a senha do banco foi para o contêiner pelo ambiente do cliente do Docker, nunca na linha de comando). As coleções leem `adminEmail`, `adminSenha` e `baseUrl` com `pm.collectionVariables`, então o runner usou **cópias** das coleções, em Temp e fora do repositório, com esses três valores preenchidos. As cópias, as saídas e o log da aplicação foram apagados no fim, depois de uma varredura por JWT e por e-mails que não fossem `.invalid` (nenhum). O contêiner e o volume foram removidos.

## Resultado por coleção

Os números são os que o newman relata. "Pedidos" inclui as 4 chamadas `pm.sendRequest` dos scripts de preparo (login do ADMIN, termos, cadastro e login do aluno) nas coleções que as têm, por isso o número executado é 4 a mais que o de pedidos escritos no arquivo (ex.: matéria, 95 no arquivo e 99 executados).

| Coleção | Pedidos | Asserções | 1ª rodada (falhas) | Depois da correção |
|---|---|---|---|---|
| `auth` (conta, signin, refresh, `/me`, negar por padrão, firewall, CORS, logout, troca de senha) | 83 | 240 | **2 falhas** (classe a) | passa: 0 falhas |
| `materia` | 99 | 124 | 0 | passa |
| `subtopico` | 127 | 192 | 0 | passa |
| `prova` (inclui a leitura do aluno) | 108 | 183 | 0 | passa |
| `questao` (inclui publicar, versões e apagar) | 137 | 276 | 0 | passa |
| `importacao` | 33 | 64 | 0 | passa |
| `tentativa` (iniciar, ler, responder, finalizar, resultado e **histórico**) | 59 | 114 | **3 falhas** (classe a) | passa: 0 falhas |
| **Total** | **646** | **1.193** | 5 falhas | **0 falhas** |

Na 1ª rodada, a `auth` executou 81 pedidos e 237 asserções (ainda sem os dois pedidos novos da correção).

## Falhas, por classe

### (a) Erro da COLEÇÃO: 2 (corrigidos)

1. **`auth`, pasta "Troca de senha": `A senha nova entra (200)` recebeu 429.** O limite real de signin é de **5 falhas por e-mail normalizado e origem em 15 minutos** (D128, D129). A pasta "Signin" já acumulava falhas de signin contra o mesmo e-mail (senha errada, senha vazia, senha de 73 bytes, Bearer lixo), e a troca de senha ainda acrescentava `A senha antiga não entra mais (401)`: o contador do e-mail passou de 5, e o signin seguinte, mesmo com a senha certa, levou 429. **A API se comportou como o contrato manda** (o limite vale antes de conferir a senha, para não revelar nada). A coleção dizia que "faz poucas chamadas por rodada e fica longe do limite", e isso não era verdade para esse e-mail. **Correção:** a pasta "Troca de senha" agora começa cadastrando (201) e autenticando (200) um usuário **novo**, com e-mail e senha gerados por script, e o resto da pasta segue com ele. A descrição da coleção foi atualizada. Sem valor algum no arquivo.
2. **`tentativa`, pasta "Finalizar e resultado": `409 — responder depois de finalizar` recebeu 415** `TIPO_NAO_SUPORTADO`, e por isso o 409 que o pedido queria provocar nunca foi alcançado. O `PUT` tinha sido escrito **sem corpo e sem `Content-Type`** (erro meu, na fatia 4, quando a coleção ainda não tinha sido rodada). **A API se comportou como o contrato manda** (o PUT exige JSON). **Correção:** o pedido ganhou o cabeçalho `Content-Type: application/json` e o corpo `{ "alternativa": "A" }`.

### (b) DEFEITO REAL da API: nenhum

Nenhuma resposta da aplicação divergiu do contrato nas 1.193 asserções, nem nas verificações extras. **O código da API não foi alterado nem precisou ser.**

### (c) Divergência do CONTRATO: nenhuma

Observações que **não** são falhas:
- O log da aplicação teve **0 erros** e 15 avisos, todos esperados: 4 violações de chave estrangeira dos `DELETE` que a API responde com 409 (`HHH000247`), 1 `PageNotFound` do `/actuator/health` que o contrato diz que ainda não existe, e **6 avisos `HV000271`** do Hibernate Validator: `@Valid` num contêiner `java.util.List` está depreciado, e deve ser aplicado ao tipo do elemento. É um resquício de código (provavelmente o DTO da importação) para tratar numa limpeza, sem efeito hoje.
- O contador do limite de tentativas fica no banco por 15 minutos: rodar a coleção `auth` de novo com a mesma origem pode dar 429, e o `Retry-After` diz quando voltar (a coleção já avisa).

## Verificações extras na aplicação real

| Verificação | Resultado |
|---|---|
| `/swagger-ui/index.html` | 200 |
| `/v3/api-docs` | 200, JSON válido, OpenAPI 3.1.0, 32 caminhos e 43 esquemas |
| `/v3/api-docs.yaml` | 200 |
| Esquema do `alternativa` do PUT de resposta | `type` `["string","null"]`, `pattern` `^[A-E]$`, em `required`, com descrição |
| Esquema do resumo do histórico (`TentativaResumoResponse`) | exatamente 10 campos: `id`, `provaId`, `tituloDaProva`, `status`, `iniciadaEm`, `prazoEm`, `finalizadaEm`, `acertos`, `nota`, `total`; nenhum de gabarito, explicação, questões ou respostas |
| Esquema do resultado e do item | resultado `nota, total, acertos, erros, emBranco, itens`; o `gabarito` só no item do resultado |
| Esquema do finalizar e da tentativa | sem gabarito, explicação nem acerto |
| Rotas de tentativa documentadas | `GET/POST /tentativas`, `GET /tentativas/{id}`, `PUT .../respostas/{questaoId}`, `POST .../finalizar`, `GET .../resultado` |
| Preflight CORS com origem **permitida** | 200, `Access-Control-Allow-Origin` igual à origem, métodos `GET,POST,PUT,PATCH,DELETE,OPTIONS`, `max-age` 3600, sem credenciais |
| Preflight CORS com origem **não permitida** | **403 `ACESSO_NEGADO`**, sem `Access-Control-Allow-Origin` (como a D123) |
| `OPTIONS` comum (sem preflight) | 401 (negado) |
| `/actuator/health` | **404** `RECURSO_NAO_ENCONTRADO` (o actuator ainda não está no projeto, como o contrato diz) |
| `/actuator` (raiz) | 401 ao anônimo e 403 ao autenticado (D113) |
| Rota sem regra (`/api/v1/rota-que-nao-existe`) | 401 ao anônimo e 403 ao autenticado (negar por padrão) |
| Método sem regra numa rota existente (`DELETE /tentativas`) | 403 |
| `GET /tentativas` sem token e token ruim | 401 `NAO_AUTENTICADO` |
| **Limite de tentativas real** em `/auth/signin` | falhas 1 a 5: 401; a 6ª: **429 `LIMITE_EXCEDIDO`**, `Retry-After: 900`, `Cache-Control: no-store` |

## O job de expiração real

Com `app.tentativas.expiracao.intervalo=PT10S` e uma **prova de 1 minuto** (a prova de duração mínima foi aceita): um aluno iniciou uma tentativa e **nada mais foi lido dela pela API** até a conferência por SQL.

| Momento (UTC) | O quê |
|---|---|
| 14:32:17.276 | tentativa iniciada; `prazoEm` 14:33:17.276 |
| 14:33:20.276 | fim da tolerância (prazo mais 3 s) |
| 14:33:29.203 | o job grava o evento `EXPIRADA` (9 s depois do limite, dentro do intervalo de 10 s) |

Conferido **por SQL**, antes de qualquer leitura pela API: `status = EXPIRADA`, `finalizada_em = prazo_em` (14:33:17.276), `nota = 0`, e os eventos eram `INICIADA` e `EXPIRADA`: **um só evento de encerramento**. O log da aplicação registrou, em INFO, `Expiração de tentativas: 1 candidatas, 1 expiradas, 0 puladas (já encerradas ou em uso) e 0 falhas.`

**Só depois** a API leu: `GET .../resultado` = 200 (`nota` 0, `total` 1, `acertos` 0, `erros` 0, `emBranco` 1, 1 item); `GET /tentativas/{id}` = 200 (`EXPIRADA`, `tempoRestanteSegundos` nulo); o histórico (`GET /tentativas`) trouxe o item `EXPIRADA`. Depois das três leituras, os eventos de encerramento continuavam **um só**.

## O que esta verificação não cobre

- A suíte de testes (roda no CI do PR e já tinha passado antes).
- HTTPS, proxy confiável e deploy (Módulo 17: ainda não existem; a aplicação só deve rodar em `localhost`).
- O envio de e-mail e o `DELETE /me` (fora da Sprint 3).
- Carga e a taxa de 503 por deadlock no início simultâneo (ver a seção 11 do contrato).

## Como repetir (sem segredo)

1. Subir um MySQL 8.4 descartável (porta livre, nome único, volume próprio) com a senha vinda de variável de ambiente.
2. Empacotar o jar (`./mvnw -Dmaven.test.skip=true package`) e rodá-lo com `DB_URL`, `DB_PASSWORD`, `JWT_SECRET`, `TERMOS_VERSAO`, `TERMOS_URL`, `ADMIN_EMAIL`, `ADMIN_SENHA`, `CORS_ALLOWED_ORIGINS=https://app.exemplo.invalid` e `SWAGGER_ENABLED=true`, **todos gerados na hora**.
3. Rodar cada coleção com o `newman` sobre uma **cópia** com `baseUrl`, `adminEmail` e `adminSenha` preenchidos, fora do repositório, e apagar a cópia no fim (o `postman/README.md` explica).
4. Derrubar a aplicação, remover o contêiner e o volume, e conferir com `git status` e `git diff` que nada sensível entrou no repositório.
