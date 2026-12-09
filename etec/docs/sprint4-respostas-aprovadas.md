# Sprint 4 (PWA básico): respostas aprovadas

Decisões do responsável para as dúvidas Q1 a Q22 do plano da Sprint 4 (React + Vite + TypeScript, PWA). **Valem como decisão aprovada.** O contrato (`contrato-api-fase1.md`) cita este arquivo; o que cada fatia implementa ganha número (D...) na própria fatia.

A fatia 0 (backend antes do front) usou D221 a D225; a janela do refresh (Q5) usou **D226 a D233** (ver `refresh-janela-respostas-aprovadas.md`); a fatia 1 (esqueleto do `web/`) usou **D234 a D238** (registradas no contrato); a fatia 2 (autenticação no front) usou **D239 a D244**; a fatia 3 (troca de conta entre abas, lista de provas e iniciar tentativa) usou **D245 a D249**; a fatia 4a (conversor e componentes de questão) usou **D250 a D252** (as respostas ao plano da fatia 4 estão em `fatia4-respostas-aprovadas.md`); a fatia 4b (carregar a tentativa e responder) usou **D253 a D257**; a fatia 4c (relógio, contador e fim do tempo) usou **D258 a D261**; a fatia 4d (finalizar a prova e tela final) usou **D262 a D266**; o ajuste da tela final neutra usou a **D267**; a fatia 5a (fila persistida em IndexedDB e retomada) usou **D268, D269, D271** e a parte de falha e validade da **D275** e a fatia 5b (uma aba por prova) usou a **D270**; a fatia 5c (o resto da fila offline) usou **D272 a D274** e fechou a D275; o ajuste do texto do logout usou a **D276**; a fatia 6a (o resultado com gabarito, plano em `web/docs/plano-fatia6-resultado-e-historico.md`) usou a **D277 a D281**; a fatia 6b (o histórico) usou a **D282** (a D279 já era a tela do resultado) e completou a D280 e a D281; a fatia 7a (manifesto, ícones provisórios, CSP, cabeçalhos e conferência do `dist/`; plano em `web/docs/plano-fatia7-pwa-csp-cabecalhos.md`) usou a **D283 a D285** (Q16 aplicada); a fatia 7b (service worker só do shell, atualização por pedido e aviso "sem conexão") usou a **D286 a D288** (Q10 e Q11 aplicadas); a fatia 8a (ambiente local de teste `npm run ver-o-app`, prova grande da semente, roteiro de navegador, texto offline sem promessa e `npm audit` de produção no CI) usou a **D289**; a 8b executou o roteiro no Chrome real do computador (sem mudança de código); a fatia 9a (tokens de design, contraste por teste, foco ao abrir tela e "Pular" sem hash) usou a **D290**; a numeração livre seguinte começa na **D291**. Falta a execução manual dos itens 12, 13, 15, 21, 22, 25 e 26 do roteiro e dos aparelhos. Nenhuma migration na fatia 0.

## Respostas

| Q | Resposta aprovada | Fatia | Onde virou decisão |
|---|---|---|---|
| Q1 | Monorepo: a pasta `web/` fica ao lado de `etec/`. | 1 | |
| Q2 | Um só `ci.yml` com dois jobs sempre executados: o atual, intacto ("Build e testes"), e o `web`, que decide por dentro se trabalha. Incluir o `web` no ruleset só depois de uma semana estável (decisão do usuário). | 1 | |
| Q3 | npm; Node LTS em `.nvmrc` e `engines` (conferir qual é LTS na data); o `CLAUDE.md` ganha as regras do front como primeira ação da fatia 1. | 1 | |
| Q4 | Access token em memória; refresh token em IndexedDB; apagar no logout e no 401 `TOKEN_INVALIDO`. Cookie `HttpOnly` fica como decisão da fase 2. Não existe armazenamento em JS à prova de XSS: a defesa real é CSP estrita, renderização segura das questões e as proteções da API. O refresh dura 24 h e isso será revisto depois do beta. | 2 | |
| Q5 | Janela de cerca de 30 s (configurável) em que o reuso do refresh recém-rotacionado emite par novo, sem revogação em massa; passada a janela, o reuso revoga tudo (D134). No front, um só refresh por vez entre as abas (Web Locks, com releitura do IndexedDB). **Mudança de segurança:** plano antes, depois parada e suítes completas. | plano próprio; depois da fatia 0 | plano escrito antes do código; D226 a D233 (e `refresh-janela-respostas-aprovadas.md`) |
| Q6 | `openapi-typescript` + `openapi-fetch`; instantâneo versionado `etec/docs/openapi.json`; teste no backend que falha quando a API muda sem o instantâneo; o job `web` roda `api:gen` e falha se o cliente não estiver em dia. | 0 e 1 | D225 |
| Q7 | Expor o `Date` no CORS. O cronômetro usa o `tempoRestanteSegundos` e o deslocamento do servidor; o servidor continua decidindo pelo instante de chegada. | 0 e 4 | D221 |
| Q8 | Guardar a tentativa ativa (questões sem gabarito e respostas) no IndexedDB para reabrir offline; apagar ao encerrar e no logout, com aviso em "Sair" se houver pendentes. | 5 | |
| Q9 | "Marcar para revisar" só local, por tentativa, sem sincronizar. | 4 | |
| Q10 | Atualização do service worker por pedido (`prompt`), nunca durante a prova, sem `skipWaiting` automático. | 7 | |
| Q11 | Não cachear imagens das questões (pré-carregar ao abrir a prova). | 7 | |
| Q12 | Fila com coalescência por questão e uma requisição por questão em voo. | 5 | |
| Q13 | Bloqueio brando de uma aba por prova (Web Locks) com "usar esta aba". | 5 | |
| Q14 | Em 0:00 a tela trava a entrada, envia a fila e chama `finalizar`. A tolerância de 3 s é folga de rede. A resposta que só chega depois de prazo mais tolerância se perde (o servidor decide por instante de chegada), e a tela avisa antes e depois. | 4 e 5 | |
| Q15 | Android: depuração USB do Chrome com `adb reverse` (sem expor nada). iPhone: túnel temporário com banco descartável, dados fictícios, credenciais aleatórias e origem CORS só do front de teste, derrubado depois. Nunca dados reais de menores antes do Módulo 17. | fechamento | |
| Q16 | A Sprint entrega CSP e cabeçalhos como arquivo de configuração neutro, testado no `vite preview`; o host (Módulo 17) só os aplica. | 7 | |
| Q17 | Semente por script (`web/e2e/seed.ts`) pela API, com conteúdo FICTÍCIO versionado. O conteúdo REAL das questões fica FORA do repositório (que é público). | 8 | |
| Q18 | **Pendente:** o usuário diz se tem Android e iPhone. | fechamento | |
| Q19 | Textos em pt-BR num único arquivo, sem i18n. | 1 | |
| Q20 | Dependências aprovadas (cada uma justificada no PR da fatia 1; versões conferidas na instalação). Runtime: `react`, `react-dom`, `react-router`, `@tanstack/react-query`, `openapi-fetch`, `idb`, `workbox-window` (via `vite-plugin-pwa`). Dev: `vite`, `typescript`, `vitest`, `@testing-library/*`, `msw`, `@playwright/test`, `@axe-core/playwright`, `eslint`, `prettier`, `openapi-typescript`. CSS Modules. **SEM DOMPurify:** o texto das questões vira elementos React por conversor próprio das seis tags (`b u i sup sub br`), escapando o resto, nunca `dangerouslySetInnerHTML`. | 1 e 4 | |
| Q21 | Ficam fora da Sprint 4, registrados como bloqueios do beta: recuperação de senha, `DELETE /me`, verificação de e-mail, decisão jurídica sobre menores (D24), texto alternativo de imagem. | | |
| Q22 | Rever os limites por origem (turma atrás do mesmo IP) no Módulo 17, com o proxy confiável. | | |

## Ordem das fatias

0 backend antes do front, 1 esqueleto do `web/`, 2 autenticação, 3 lista de provas e iniciar, 4 tela da prova, 5 fila offline, 6 resultado e histórico, 7 PWA, 8 E2E contra a API real. **Paradas em 0, 1, 2, 4, 5, 7 e 8.**

## O que a fatia 0 fez (backend)

| Item | Decisão |
|---|---|
| `required` correto nos esquemas de resposta do OpenAPI, confrontado com o JSON real por teste | D223 |
| Erros 401, 403, 429 e 503 documentados com o `ErrorResponse` (sem inventar status) | D224 |
| `Date` exposto no CORS (Q7) | D221 |
| `Cache-Control: no-store`: medido na aplicação real, já vale em TODAS as respostas; o que faltava era a garantia, agora um teste | D222 |
| Instantâneo `etec/docs/openapi.json`, teste de defasagem, `operationId` estável e a regra "toda mudança de API atualiza o instantâneo no mesmo PR" | D225 |
| Texto do contrato: a linha do `POST /tentativas` (o stub libera o ADMIN, mas a rota é só do STUDENT, D192) e o "ETEC até a prova ter programa" velho | contrato, seção 6 |

## Mudanças de teste que esta fatia exigiu

- `SwaggerLigadoTest`: 21 asserções que diziam que 401 e 403 **não** estavam no OpenAPI passaram a dizer que **estão** (D224). É a inversão de uma decisão da Sprint 2 (documentar só o que o código da rota devolve), por escolha do responsável; o teste novo `deve_documentar_401_403_429_e_503_...` cobre o que ficou e o que não deve existir (por exemplo 403 em rota pública e 429 em leitura).
- `CorsTest` e `CorsPropertiesTest`: a lista exata de cabeçalhos expostos passou de `Location, Retry-After` para `Location, Retry-After, Date`.
- Os dois testes novos do OpenAPI (`OpenApiRespostasReaisIntegracaoTest` e `OpenApiInstantaneoIntegracaoTest`) precisam do `/v3/api-docs` ligado e usam **um segundo contexto**, com `springdoc.api-docs.enabled=true` (o mesmo para os dois, então um só contexto a mais). Não dá para ligar no contexto compartilhado: o `AutorizacaoIntegracaoTest` prova que `/v3/api-docs` e `/swagger-ui` são NEGADOS na configuração padrão, como em produção.
