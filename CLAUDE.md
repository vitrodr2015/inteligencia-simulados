# CLAUDE.md

Guia para o Claude Code trabalhar neste repositório.

## 1. Visão do projeto

**Simulados ETEC — Backend.** API REST para simulados online da ETEC: o aluno faz uma prova cronometrada, vê a nota e o gabarito.

- Arquitetura: monólito modular.
- Futuro (não antecipar): desempenho por subtópico, planos pagos, responsável, outros exames (ENEM, OAB).
- O processo segue o Playbook2 (módulos, "pronto quando", sabotagem). Parte de nuvem (AWS) adiada.

## 2. Stack

| Item | Situação |
|---|---|
| Java 25, Spring Boot 4.2.0, Maven (`mvnw`) | Atual (ver `etec/pom.xml`) |
| `spring-boot-starter-webmvc`, `devtools`, `webmvc-test` | Atual |
| MySQL 8.4, Flyway, JWT (java-jwt), BCrypt, Spring Security 7, Spring Data 4 | Planejado, ainda não adicionado |
| JUnit 5, Mockito, MockMvc, Testcontainers, REST Assured, springdoc-openapi | Planejado, ainda não adicionado |

- Boot 4 traz Spring 7, Spring Security 7, Spring Data 4 e Jackson 3.
- Dependência entra no módulo que a exige, com aviso e justificativa.

**ATENÇÃO Boot 4:** confirmar versões e pacotes reais antes de usar receitas antigas (não compilam). Exemplos:
- starters `spring-boot-starter-webmvc` e `spring-boot-starter-flyway` (+ `flyway-mysql`);
- Jackson 3 em `tools.jackson` (as anotações continuam em `com.fasterxml.jackson.annotation`);
- `@WebMvcTest` em `org.springframework.boot.webmvc.test.autoconfigure`;
- `PropertyReferenceException` em `org.springframework.data.core`.

## 3. Estrutura do repositório

```
/                         # raiz do repositório
  CLAUDE.md
  .github/                # CI (GitHub Actions) e Dependabot
  etec/                   # projeto Spring Boot
    pom.xml
    src/main/java/br/simulado/etec/     # EtecApplication é o ponto de entrada
    src/main/resources/application.properties
    src/test/java/br/simulado/etec/
```

### Pacotes (organizados por domínio)

Pacote base: `br.simulado.etec`

```
auth, usuarios, catalogo, tentativas, desempenho, assinatura, admin, shared
```

| Domínio | Responsabilidade |
|---|---|
| `auth` | login, refresh, cadastro |
| `usuarios` | perfil, consentimento, papéis |
| `catalogo` | programas, matérias, subtópicos, provas, questões |
| `tentativas` | tentativas, respostas, nota |
| `desempenho` | relatórios (fase 2) |
| `assinatura` | planos, entitlements, pagamento |
| `admin` | importação e revisão de questões |
| `shared` | transversal: `exception`, `config`, `security` |

Cada domínio contém: `controller`, `service`, `repository`, `model`, `dto`, `mapper`.

**Regras de camada**
- O controller só fala HTTP; o service guarda regras e transações.
- Dependência em um sentido só: `controller → service → repository/model`.
- Um domínio nunca acessa o repository de outro; usa o service desse domínio.

## 4. Comandos

Rodar de dentro de `etec/` (no PowerShell/cmd use `mvnw.cmd`):

```bash
./mvnw spring-boot:run     # sobe a aplicação
./mvnw verify              # compila e roda todos os testes (usar antes de concluir tarefa)
./mvnw clean package       # gera o jar em target/
```

## 5. Convenções de código

**API**
- Rotas sob `/api/v1`.
- Recursos expostos por `public_id` (UUID); `id` BIGINT é só interno.
- DTOs de entrada e de saída (records), separados das entidades. A entidade JPA nunca sai pela API.
- Validação com Bean Validation nos DTOs.
- Erros sempre no mesmo formato (`ErrorResponse`). 500 com mensagem genérica; pilha só no log.
- Ordem de validação: corpo (400), id (400), existência (404), conflito (409), alteração.
- Rota nova nasce fechada (negar por padrão).

**Dados**
- Datas em UTC (`Instant`). Relógio injetável (`Clock`) para testar tempo.
- Toda tabela com `criado_em` e `atualizado_em`.
- Nomes de tabela no singular e de coluna em snake_case, em português, sem acento (ex.: `data_nascimento`, `criado_em`).
- Migrations Flyway em `src/main/resources/db/migration`, nome `V{n}__descricao.sql`.
- **NUNCA** editar uma migration já aplicada; corrige-se com uma nova.
- `ddl-auto: validate`, `open-in-view: false`. Nunca `ddl-auto: update`.

**Segurança**
- Segredos só por variável de ambiente, SEM valor padrão; a aplicação não sobe sem eles.
- Nunca logar senha, token, segredo ou dado sensível.

**Geral**
- Mensagens para o usuário em português.

## 6. Testes

- Unitário de service (Mockito) para regras de negócio.
- Web (MockMvc) para contrato.
- Integração com Testcontainers (MySQL real) para fluxo e concorrência. Todo endpoint tem teste de integração.
- Nome do teste pelo cenário: `deve_<resultado>_quando_<condição>`.
- Comando da suíte completa: `./mvnw clean verify` (a regra de quando rodá-la está logo abaixo).

### Testes (regra de trabalho)

1. Durante o desenvolvimento e nas sabotagens, rode só os testes afetados (`./mvnw -Dtest=...`), conferindo no log que não houve erro de compilação ("Unresolved compilation"). Nas sabotagens use `clean`. O que a sabotagem prova é que o teste certo falha por causa dela.
2. Antes do commit, rode UMA vez `./mvnw clean verify` completo, sem `DB_PASSWORD`, `JWT_SECRET`, `DB_URL`, `ADMIN_EMAIL` e `ADMIN_SENHA` no ambiente, e informe no relatório a contagem de testes e as falhas. Isso nunca é pulado.
3. Se a mudança tocar código compartilhado (segurança, autenticação, configuração, helpers de teste, migrations), rode a suíte completa também no meio do trabalho, não só no fim.
4. Segurança e autenticação seguem com suíte completa várias vezes. A regra do subconjunto vale primeiro para as fatias de CRUD (Prova, Questão, Tentativa), onde o trabalho fica dentro do próprio pacote. Reavaliar depois de dois ou três módulos.
5. Nenhum teste é removido ou enfraquecido para ganhar tempo. O CI roda a suíte inteira no PR, e só se mescla com o CI verde.

## 7. Regras do produto que não podem quebrar

- Questão só publica com subtópico e **exatamente um** gabarito válido.
- Questão publicada é imutável; editar cria nova versão.
- O cronômetro da prova é do servidor (`started_at`, `deadline_at`); o cliente só exibe.
- Resposta salva é idempotente. Gravar: alternativa, acerto, tempo gasto, horário e versão da questão.
- Endpoints que serão premium passam pelo serviço de entitlements.
- Dados de menores de idade: LGPD (consentimento, exclusão de conta, sem dados sensíveis em logs).

## 8. Princípios do playbook (valem sempre)

1. Prova antes de "pronto": teste passando ou resposta real. Nunca "acho que funciona".
2. Sabotar para confirmar: quebrar de um jeito conhecido, ver o teste falhar, restaurar (arquivo idêntico).
3. Segredo nunca no repositório, nem em log, nem em chat.
4. Negar por padrão: rota nova nasce fechada.
5. A fonte da verdade é o banco, não o token nem o cache.
6. Falhar cedo e com mensagem clara, na subida.
7. Migration aplicada nunca se edita; corrige-se com uma nova.
8. Anotar enquanto faz (`PassoAPasso.md` e `memoria.md`).

## 9. Definição de pronto (todo módulo/tarefa)

1. A prova do "Pronto quando" foi mostrada.
2. A sabotagem foi feita e desfeita.
3. A suíte inteira passa (`./mvnw clean verify`, uma vez antes do commit, ver a regra da seção 6) com os segredos fora do ambiente (como no CI).
4. A documentação da API, se mudou, está atualizada.
5. Nada sensível entrou nos arquivos.
6. A tarefa foi anotada.

## 10. Fluxo de trabalho

1. Ler este `CLAUDE.md` e a tarefa.
2. Apresentar o plano antes de codar. Um passo por vez.
3. Implementar em passos pequenos, com testes.
4. Rodar os testes afetados a cada passo e, antes do commit, `./mvnw clean verify` completo (regra de trabalho da seção 6).
5. Conferir os critérios de aceite e a definição de pronto; listar o que ficou pendente.

## 11. O que NÃO fazer

- Sem microsserviços, Redis, filas ou dependências novas sem avisar e justificar.
- Não antecipar escopo de outras tarefas.
- Não alterar migrations antigas nem arquivos fora do escopo da tarefa.
- Não commitar `target/` nem `HELP.md` (já no `.gitignore`).
- **Busca de texto no repositório: SEMPRE `git grep`** (só arquivos versionados). NUNCA `grep -r`, `rg` sem restrição, `find ... -exec grep` nem varredura de pasta inteira: o `etec/config/application-local.yml` é ignorado pelo git, é do usuário e NUNCA deve ser lido nem impresso.
- Ação irreversível (merge na `main`, deploy, mexer em infraestrutura) só com confirmação explícita do responsável; a confirmação de uma ação não vale para a próxima.

## 12. Git e CI

- Remoto: `https://github.com/vitrodr2015/inteligencia-simulados.git`, branch principal `main`.
- Fluxo: `feature/*` → PR para a `develop`; a `main` só recebe PR de `release/X.Y.Z` (ou hotfix) vindo da `develop`.
- A `main` é protegida (ruleset `proteger-main`): só entra por pull request com o check **Build e testes** verde.
- Nunca commitar direto na `main`/`develop`; sempre por branch e PR.
- Só fazer commit/push quando o usuário pedir.
- CI: `.github/workflows/ci.yml` confere o fim de linha no índice (nenhum arquivo de texto com CRLF ou misto) e roda `./mvnw verify`, em PRs e em push na `develop` e na `main`. Dependabot semanal (Maven, npm em `web/` e Actions). O job **Front (web)** roda sempre e só trabalha quando muda `web/`, o instantâneo do OpenAPI ou o `ci.yml`; ele ainda não é check obrigatório da `main`.
- CD: ainda não definido (destino de deploy em aberto).

## 13. Regras do front (web/)

O front é um PWA React em `web/`, ao lado de `etec/` (monorepo). Estas regras valem para tudo que for escrito lá; as de 1 a 8 têm guarda automática (teste, lint ou `api:check`) sempre que possível.

1. **Token:** o access token vive só em memória (dentro do gerente de sessão, nunca em armazenamento persistido) e o refresh só em IndexedDB. NUNCA `localStorage` nem `sessionStorage` para token, e nunca token em log, URL ou mensagem de erro.
2. **HTML:** proibido `dangerouslySetInnerHTML` e proibido DOMPurify. O texto de questão só vira elementos React pelo conversor próprio das seis tags (`b`, `u`, `i`, `sup`, `sub`, `br`), escapando o resto.
3. **Tipos da API:** SEMPRE gerados do instantâneo `etec/docs/openapi.json`, nunca escritos nem editados à mão (`web/src/api/schema.d.ts` é gerado). Toda mudança de API no backend atualiza o instantâneo no mesmo PR (D225) e o cliente é regenerado (`npm run api:gen`); o `api:check` falha se estiver defasado.
4. **Refresh:** um refresh por vez entre as abas (Web Locks, com releitura do IndexedDB). Nunca repetir um refresh de resultado desconhecido depois de cerca de 20 s do primeiro envio; depois disso, ir ao login SEM reapresentar o token (D233).
5. **Service worker:** NUNCA guarda respostas de `/api`, só o shell do app. A atualização só acontece por pedido do usuário e NUNCA durante uma prova; sem `skipWaiting` automático.
6. **Textos:** todo texto de interface fica no arquivo único de textos pt-BR (`web/src/textos.ts`), sem i18n.
7. **Tempo:** o servidor decide o tempo (o instante de chegada); o cliente só exibe (`tempoRestanteSegundos` e o deslocamento do cabeçalho `Date`).
8. **Conteúdo:** conteúdo REAL de questões nunca entra no repositório (público); só semente FICTÍCIA versionada.
9. **Dependências:** dependência nova só com justificativa no PR e versão exata (`save-exact`); cada uma entra na fatia que a usa.
10. **Processo:** vale o mesmo do backend: estimativa por etapa escrita ANTES do código, sabotagens que derrubem o teste certo, nenhum teste removido ou enfraquecido, um processo pesado por vez, e relatório com tabela estimado × real e dúvidas numeradas. O comando único `npm run verificar` (dentro de `web/`) é exatamente o que o CI roda e tem de passar antes do commit.
11. **Texto de questão:** só pelo conversor em `web/src/texto/` (componente `Texto`), e NUNCA por outra via: sem HTML cru, sem `innerHTML` e afins, sem analisador de HTML (guarda automática). A entrada é tratada como hostil (D250).
12. **Imagens de questão:** só pelo componente `ImagemDaQuestao` e pelo pré-carregamento de `useImagensDaProva` (https, sem credenciais, nunca `alt` vazio, nunca bloqueia a questão; D251). Texto alternativo é bloqueio do beta.
13. **Gabarito:** a tela da prova só conhece a questão pelo view-model de lista branca (`web/src/questao/paraTela.ts`) e nada sob ela importa o tipo do resultado nem chama `/resultado` (D252).
14. **Respostas:** o PUT de resposta só sai pela camada de envio (`FilaDeRespostas`, `web/src/tentativa/`); a tela nunca chama a API direto. Sem `tempoGastoMs` até a decisão de LGPD (D24). Nada pendente de uma conta é enviado com a sessão de outra (D254, D257).
15. **Correção na tela:** durante a prova nunca aparece "certa", "errada", gabarito nem explicação, nem o valor que o servidor devolve ao salvar como se fosse correção (D252, D255).
16. **Tempo na tela:** o tempo restante só vem do módulo do relógio (`web/src/relogio/`, D258): nada na tela da prova lê `Date.now` nem `performance.now` para decidir o prazo (guarda automática), e o contador só exibe; quem decide o prazo é o servidor.
17. **Fim do tempo:** NUNCA finalizar no escuro. O 0:00 só finaliza depois de conferir com o servidor (GET, D259), e o finalizar só sai por `finalizarTentativa` (conta conferida, D260). Sem `tempoGastoMs`.
19. **Fila persistida:** a fila de respostas e as marcas em IndexedDB (`web/src/fila/`) só guardam ids públicos, letras (ou null), sequência, marcas e carimbos de tempo, NUNCA token, e-mail, nome, gabarito, explicação, enunciado nem `tempoGastoMs`; a fila de uma conta nunca é lida nem enviada por outra (o carregamento lê só o prefixo da conta atual e o envio confere `contaAtual()`); o disco nunca segura o PUT por mais de 1 s e, se falhar, a fila cai para a memória com o aviso (D268, D269, D271 e D275).# CLAUDE.md

Guia para o Claude Code trabalhar neste repositório.

## 1. Visão do projeto

**Simulados ETEC — Backend.** API REST para simulados online da ETEC: o aluno faz uma prova cronometrada, vê a nota e o gabarito.

- Arquitetura: monólito modular.
- Futuro (não antecipar): desempenho por subtópico, planos pagos, responsável, outros exames (ENEM, OAB).
- O processo segue o Playbook2 (módulos, "pronto quando", sabotagem). Parte de nuvem (AWS) adiada.

## 2. Stack

| Item | Situação |
|---|---|
| Java 25, Spring Boot 4.2.0, Maven (`mvnw`) | Atual (ver `etec/pom.xml`) |
| `spring-boot-starter-webmvc`, `devtools`, `webmvc-test` | Atual |
| MySQL 8.4, Flyway, JWT (java-jwt), BCrypt, Spring Security 7, Spring Data 4 | Planejado, ainda não adicionado |
| JUnit 5, Mockito, MockMvc, Testcontainers, REST Assured, springdoc-openapi | Planejado, ainda não adicionado |

- Boot 4 traz Spring 7, Spring Security 7, Spring Data 4 e Jackson 3.
- Dependência entra no módulo que a exige, com aviso e justificativa.

**ATENÇÃO Boot 4:** confirmar versões e pacotes reais antes de usar receitas antigas (não compilam). Exemplos:
- starters `spring-boot-starter-webmvc` e `spring-boot-starter-flyway` (+ `flyway-mysql`);
- Jackson 3 em `tools.jackson` (as anotações continuam em `com.fasterxml.jackson.annotation`);
- `@WebMvcTest` em `org.springframework.boot.webmvc.test.autoconfigure`;
- `PropertyReferenceException` em `org.springframework.data.core`.

## 3. Estrutura do repositório

```
/                         # raiz do repositório
  CLAUDE.md
  .github/                # CI (GitHub Actions) e Dependabot
  etec/                   # projeto Spring Boot
    pom.xml
    src/main/java/br/simulado/etec/     # EtecApplication é o ponto de entrada
    src/main/resources/application.properties
    src/test/java/br/simulado/etec/
```

### Pacotes (organizados por domínio)

Pacote base: `br.simulado.etec`

```
auth, usuarios, catalogo, tentativas, desempenho, assinatura, admin, shared
```

| Domínio | Responsabilidade |
|---|---|
| `auth` | login, refresh, cadastro |
| `usuarios` | perfil, consentimento, papéis |
| `catalogo` | programas, matérias, subtópicos, provas, questões |
| `tentativas` | tentativas, respostas, nota |
| `desempenho` | relatórios (fase 2) |
| `assinatura` | planos, entitlements, pagamento |
| `admin` | importação e revisão de questões |
| `shared` | transversal: `exception`, `config`, `security` |

Cada domínio contém: `controller`, `service`, `repository`, `model`, `dto`, `mapper`.

**Regras de camada**
- O controller só fala HTTP; o service guarda regras e transações.
- Dependência em um sentido só: `controller → service → repository/model`.
- Um domínio nunca acessa o repository de outro; usa o service desse domínio.

## 4. Comandos

Rodar de dentro de `etec/` (no PowerShell/cmd use `mvnw.cmd`):

```bash
./mvnw spring-boot:run     # sobe a aplicação
./mvnw verify              # compila e roda todos os testes (usar antes de concluir tarefa)
./mvnw clean package       # gera o jar em target/
```

## 5. Convenções de código

**API**
- Rotas sob `/api/v1`.
- Recursos expostos por `public_id` (UUID); `id` BIGINT é só interno.
- DTOs de entrada e de saída (records), separados das entidades. A entidade JPA nunca sai pela API.
- Validação com Bean Validation nos DTOs.
- Erros sempre no mesmo formato (`ErrorResponse`). 500 com mensagem genérica; pilha só no log.
- Ordem de validação: corpo (400), id (400), existência (404), conflito (409), alteração.
- Rota nova nasce fechada (negar por padrão).

**Dados**
- Datas em UTC (`Instant`). Relógio injetável (`Clock`) para testar tempo.
- Toda tabela com `criado_em` e `atualizado_em`.
- Nomes de tabela no singular e de coluna em snake_case, em português, sem acento (ex.: `data_nascimento`, `criado_em`).
- Migrations Flyway em `src/main/resources/db/migration`, nome `V{n}__descricao.sql`.
- **NUNCA** editar uma migration já aplicada; corrige-se com uma nova.
- `ddl-auto: validate`, `open-in-view: false`. Nunca `ddl-auto: update`.

**Segurança**
- Segredos só por variável de ambiente, SEM valor padrão; a aplicação não sobe sem eles.
- Nunca logar senha, token, segredo ou dado sensível.

**Geral**
- Mensagens para o usuário em português.

## 6. Testes

- Unitário de service (Mockito) para regras de negócio.
- Web (MockMvc) para contrato.
- Integração com Testcontainers (MySQL real) para fluxo e concorrência. Todo endpoint tem teste de integração.
- Nome do teste pelo cenário: `deve_<resultado>_quando_<condição>`.
- Comando da suíte completa: `./mvnw clean verify` (a regra de quando rodá-la está logo abaixo).

### Testes (regra de trabalho)

1. Durante o desenvolvimento e nas sabotagens, rode só os testes afetados (`./mvnw -Dtest=...`), conferindo no log que não houve erro de compilação ("Unresolved compilation"). Nas sabotagens use `clean`. O que a sabotagem prova é que o teste certo falha por causa dela.
2. Antes do commit, rode UMA vez `./mvnw clean verify` completo, sem `DB_PASSWORD`, `JWT_SECRET`, `DB_URL`, `ADMIN_EMAIL` e `ADMIN_SENHA` no ambiente, e informe no relatório a contagem de testes e as falhas. Isso nunca é pulado.
3. Se a mudança tocar código compartilhado (segurança, autenticação, configuração, helpers de teste, migrations), rode a suíte completa também no meio do trabalho, não só no fim.
4. Segurança e autenticação seguem com suíte completa várias vezes. A regra do subconjunto vale primeiro para as fatias de CRUD (Prova, Questão, Tentativa), onde o trabalho fica dentro do próprio pacote. Reavaliar depois de dois ou três módulos.
5. Nenhum teste é removido ou enfraquecido para ganhar tempo. O CI roda a suíte inteira no PR, e só se mescla com o CI verde.

## 7. Regras do produto que não podem quebrar

- Questão só publica com subtópico e **exatamente um** gabarito válido.
- Questão publicada é imutável; editar cria nova versão.
- O cronômetro da prova é do servidor (`started_at`, `deadline_at`); o cliente só exibe.
- Resposta salva é idempotente. Gravar: alternativa, acerto, tempo gasto, horário e versão da questão.
- Endpoints que serão premium passam pelo serviço de entitlements.
- Dados de menores de idade: LGPD (consentimento, exclusão de conta, sem dados sensíveis em logs).

## 8. Princípios do playbook (valem sempre)

1. Prova antes de "pronto": teste passando ou resposta real. Nunca "acho que funciona".
2. Sabotar para confirmar: quebrar de um jeito conhecido, ver o teste falhar, restaurar (arquivo idêntico).
3. Segredo nunca no repositório, nem em log, nem em chat.
4. Negar por padrão: rota nova nasce fechada.
5. A fonte da verdade é o banco, não o token nem o cache.
6. Falhar cedo e com mensagem clara, na subida.
7. Migration aplicada nunca se edita; corrige-se com uma nova.
8. Anotar enquanto faz (`PassoAPasso.md` e `memoria.md`).

## 9. Definição de pronto (todo módulo/tarefa)

1. A prova do "Pronto quando" foi mostrada.
2. A sabotagem foi feita e desfeita.
3. A suíte inteira passa (`./mvnw clean verify`, uma vez antes do commit, ver a regra da seção 6) com os segredos fora do ambiente (como no CI).
4. A documentação da API, se mudou, está atualizada.
5. Nada sensível entrou nos arquivos.
6. A tarefa foi anotada.

## 10. Fluxo de trabalho

1. Ler este `CLAUDE.md` e a tarefa.
2. Apresentar o plano antes de codar. Um passo por vez.
3. Implementar em passos pequenos, com testes.
4. Rodar os testes afetados a cada passo e, antes do commit, `./mvnw clean verify` completo (regra de trabalho da seção 6).
5. Conferir os critérios de aceite e a definição de pronto; listar o que ficou pendente.

## 11. O que NÃO fazer

- Sem microsserviços, Redis, filas ou dependências novas sem avisar e justificar.
- Não antecipar escopo de outras tarefas.
- Não alterar migrations antigas nem arquivos fora do escopo da tarefa.
- Não commitar `target/` nem `HELP.md` (já no `.gitignore`).
- **Busca de texto no repositório: SEMPRE `git grep`** (só arquivos versionados). NUNCA `grep -r`, `rg` sem restrição, `find ... -exec grep` nem varredura de pasta inteira: o `etec/config/application-local.yml` é ignorado pelo git, é do usuário e NUNCA deve ser lido nem impresso.
- Ação irreversível (merge na `main`, deploy, mexer em infraestrutura) só com confirmação explícita do responsável; a confirmação de uma ação não vale para a próxima.

## 12. Git e CI

- Remoto: `https://github.com/vitrodr2015/inteligencia-simulados.git`, branch principal `main`.
- Fluxo: `feature/*` → PR para a `develop`; a `main` só recebe PR de `release/X.Y.Z` (ou hotfix) vindo da `develop`.
- A `main` é protegida (ruleset `proteger-main`): só entra por pull request com o check **Build e testes** verde.
- Nunca commitar direto na `main`/`develop`; sempre por branch e PR.
- Só fazer commit/push quando o usuário pedir.
- CI: `.github/workflows/ci.yml` confere o fim de linha no índice (nenhum arquivo de texto com CRLF ou misto) e roda `./mvnw verify`, em PRs e em push na `develop` e na `main`. Dependabot semanal (Maven, npm em `web/` e Actions). O job **Front (web)** roda sempre e só trabalha quando muda `web/`, o instantâneo do OpenAPI ou o `ci.yml`; ele ainda não é check obrigatório da `main`.
- CD: ainda não definido (destino de deploy em aberto).

## 13. Regras do front (web/)

O front é um PWA React em `web/`, ao lado de `etec/` (monorepo). Estas regras valem para tudo que for escrito lá; as de 1 a 8 têm guarda automática (teste, lint ou `api:check`) sempre que possível.

1. **Token:** o access token vive só em memória (dentro do gerente de sessão, nunca em armazenamento persistido) e o refresh só em IndexedDB. NUNCA `localStorage` nem `sessionStorage` para token, e nunca token em log, URL ou mensagem de erro.
2. **HTML:** proibido `dangerouslySetInnerHTML` e proibido DOMPurify. O texto de questão só vira elementos React pelo conversor próprio das seis tags (`b`, `u`, `i`, `sup`, `sub`, `br`), escapando o resto.
3. **Tipos da API:** SEMPRE gerados do instantâneo `etec/docs/openapi.json`, nunca escritos nem editados à mão (`web/src/api/schema.d.ts` é gerado). Toda mudança de API no backend atualiza o instantâneo no mesmo PR (D225) e o cliente é regenerado (`npm run api:gen`); o `api:check` falha se estiver defasado.
4. **Refresh:** um refresh por vez entre as abas (Web Locks, com releitura do IndexedDB). Nunca repetir um refresh de resultado desconhecido depois de cerca de 20 s do primeiro envio; depois disso, ir ao login SEM reapresentar o token (D233).
5. **Service worker:** NUNCA guarda respostas de `/api`, só o shell do app. A atualização só acontece por pedido do usuário e NUNCA durante uma prova; sem `skipWaiting` automático.
6. **Textos:** todo texto de interface fica no arquivo único de textos pt-BR (`web/src/textos.ts`), sem i18n.
7. **Tempo:** o servidor decide o tempo (o instante de chegada); o cliente só exibe (`tempoRestanteSegundos` e o deslocamento do cabeçalho `Date`).
8. **Conteúdo:** conteúdo REAL de questões nunca entra no repositório (público); só semente FICTÍCIA versionada.
9. **Dependências:** dependência nova só com justificativa no PR e versão exata (`save-exact`); cada uma entra na fatia que a usa.
10. **Processo:** vale o mesmo do backend: estimativa por etapa escrita ANTES do código, sabotagens que derrubem o teste certo, nenhum teste removido ou enfraquecido, um processo pesado por vez, e relatório com tabela estimado × real e dúvidas numeradas. O comando único `npm run verificar` (dentro de `web/`) é exatamente o que o CI roda e tem de passar antes do commit.
11. **Texto de questão:** só pelo conversor em `web/src/texto/` (componente `Texto`), e NUNCA por outra via: sem HTML cru, sem `innerHTML` e afins, sem analisador de HTML (guarda automática). A entrada é tratada como hostil (D250).
12. **Imagens de questão:** só pelo componente `ImagemDaQuestao` e pelo pré-carregamento de `useImagensDaProva` (https, sem credenciais, nunca `alt` vazio, nunca bloqueia a questão; D251). Texto alternativo é bloqueio do beta.
13. **Gabarito:** a tela da prova só conhece a questão pelo view-model de lista branca (`web/src/questao/paraTela.ts`) e nada sob ela importa o tipo do resultado nem chama `/resultado` (D252).
14. **Respostas:** o PUT de resposta só sai pela camada de envio (`FilaDeRespostas`, `web/src/tentativa/`); a tela nunca chama a API direto. Sem `tempoGastoMs` até a decisão de LGPD (D24). Nada pendente de uma conta é enviado com a sessão de outra (D254, D257).
15. **Correção na tela:** durante a prova nunca aparece "certa", "errada", gabarito nem explicação, nem o valor que o servidor devolve ao salvar como se fosse correção (D252, D255).
16. **Tempo na tela:** o tempo restante só vem do módulo do relógio (`web/src/relogio/`, D258): nada na tela da prova lê `Date.now` nem `performance.now` para decidir o prazo (guarda automática), e o contador só exibe; quem decide o prazo é o servidor.
17. **Fim do tempo:** NUNCA finalizar no escuro. O 0:00 só finaliza depois de conferir com o servidor (GET, D259), e o finalizar só sai por `finalizarTentativa` (conta conferida, D260). Sem `tempoGastoMs`.
19. **Fila persistida:** a fila de respostas e as marcas em IndexedDB (`web/src/fila/`) só guardam ids públicos, letras (ou null), sequência, marcas e carimbos de tempo, NUNCA token, e-mail, nome, gabarito, explicação, enunciado nem `tempoGastoMs`; a fila de uma conta nunca é lida nem enviada por outra (o carregamento lê só o prefixo da conta atual e o envio confere `contaAtual()`); o disco nunca segura o PUT por mais de 1 s e, se falhar, a fila cai para a memória com o aviso (D268, D269, D271 e D275).
18. **Finalizar pelo botão:** só depois da confirmação em linha e pela MESMA máquina do 0:00 (`finalizarAgora`, single-flight); a conferência com o servidor ao abrir nunca sobrescreve escolha pendente; a tela final mostra SÓ a lista branca do finalizar (nota, total, acertos, erros, emBranco), lida pelo mapeador `resultadoDoFinalizar`, e nunca chama `/resultado` (D263 a D265).