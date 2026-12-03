# Plano: janela de reaproveitamento do refresh token

> **Cópia no repositório, CORRIGIDA depois das respostas aprovadas** (`refresh-janela-respostas-aprovadas.md`). Mudanças em relação ao plano original: a tabela B3 (nova linha: token revogado por um REAPROVEITAMENTO é REUSO mesmo dentro da janela, Q10), o item C3 (a corrida era descrita de forma otimista), o passo 2 de B4, a migration D1 (novo motivo `REAPROVEITAMENTO`), D2 e o teste F2. As recomendações do plano valem onde as respostas aprovadas não dizem outra coisa.

Só plano: sem código, nada alterado no repositório. Base: `SessaoService`, `AuthService.refresh`, `RefreshToken`, `RefreshTokenRepository`, a migration V5, `SessaoIntegracaoTest`, `AppDeLimite`/`RelogioDeTeste`, o contrato (D49, D133 a D139, seção 11) e o plano da Sprint 4 (B2).

Convenção: **[código]** é o que li no código; **[contrato]** é o que está decidido; **[proposta]** é sugestão minha; **Qn** é dúvida para você (no fim, com recomendação).

---

## A. O problema, como o código é hoje [código]

1. `AuthService.refresh`: valida o JWT (tipo refresh), busca o usuário ativo, confere a `versao` do claim, e chama `SessaoService.rotacionar`.
2. `rotacionar` (transação): `UPDATE refresh_token SET revogado_em, motivo_revogacao = 'ROTACAO' WHERE jti = ? AND revogado_em IS NULL AND expira_em > agora`. Se afetou **1** linha, emite o par novo e insere o refresh novo; se afetou **0**, devolve vazio.
3. Se não rotacionou, `foiRotacionado(jti)`: a linha existe com `motivo_revogacao = 'ROTACAO'`? Então `encerrarTodasAsSessoes(usuario, REUSO)` (revoga **todos** os refresh do usuário e incrementa `usuario.versao_token`, o que derruba todos os access vivos) e responde 401 `TOKEN_INVALIDO`.
4. A tabela guarda **só o jti** (D133: "nunca o token"), o usuário, `expira_em`, `revogado_em`, `motivo_revogacao`. Não há ligação entre o refresh velho e o novo, nem "família" (D49).
5. Hoje não há nenhum registro de log nem evento de auth no refresh (o `AuthService` não tem logger; só um `LOG.debug` em `encerrarTodasAsSessoes`).

**Quando isso morde (PWA):** (a) duas abas renovam ao mesmo tempo com o mesmo refresh: uma ganha, a outra é indistinguível de um roubo; (b) a rede cai depois de o servidor rotacionar e antes de a resposta chegar: o cliente repete o mesmo refresh e é tratado como roubo. Nos dois casos o usuário perde a sessão em **todos** os aparelhos. O contrato já registra isso como risco a rever na Sprint do front (seção 11, "Ciclo de vida do token", item a).

---

## B. Desenho proposto

### B1. Regra em uma frase
Reapresentar um refresh **já rotacionado** dentro de uma **janela curta** (30 s, configurável) devolve um **par novo, filho do mesmo**, desde que o **filho anterior ainda não tenha sido usado**, que esse refresh **ainda não tenha sido reaproveitado** e que ele **não tenha sido revogado por um reaproveitamento** (Q10); em qualquer outro caso de reuso, vale a D134 (revoga tudo).

### B2. As três alternativas para "o que o reuso na janela devolve"

| | (A) **Par novo, filho do mesmo** (recomendada) | (B) O **mesmo par já emitido** | (C) 401 **sem** revogação em massa |
|---|---|---|---|
| O que o cliente recebe | um par **novo** (T2); o filho T1, que o cliente nunca recebeu ou já abandonou, é revogado | exatamente o par da primeira resposta (T1) | nada; precisa entrar de novo |
| Resposta perdida | recupera a sessão sem login | recupera a sessão sem login | **perde a sessão** (mas só nesse aparelho) |
| Duas abas | as duas continuam logadas (a última vence; o front serializa) | as duas continuam logadas, ficam com o **mesmo** par | a segunda aba perde a sessão |
| Mudança no servidor | migration (colunas), lógica nova na rotação | exige **reconstruir** o token: guardar `iat`/`exp`/jti do acesso e refazer a assinatura, ou guardar o token (**proibido pela D133**) | só a regra do reuso (sem colunas novas) |
| Segurança | um só filho vivo por vez; o roubo dentro da janela vira uma corrida **detectável** (ver C) | **oráculo**: qualquer portador do T0 recebe o mesmo par quantas vezes quiser na janela, sem deixar rastro e sem consumir nada | **melhor**: zero janela de ataque |
| Complexidade | média | alta e frágil (a assinatura tem de sair idêntica) | baixa |
| Custo para o usuário | nenhum | nenhum | login de novo (a fila local sobrevive, a prova também) |

**Recomendação: (A).** (B) é a única que dá "idempotência de verdade", mas exige recompor o token (ou guardá-lo), o que quebra uma regra do projeto e cria um oráculo de replay. (C) é a mais segura, mas devolve o problema que a Sprint quer resolver: em rede móvel ruim a resposta perdida acontece, e o aluno é jogado para o login no meio de uma prova. (A) resolve o caso comum e mantém o roubo detectável.

### B3. A regra completa de (A)

Entrada: refresh **T0** (assinatura e `versao` válidas, usuário ativo, como hoje).

| Situação de T0 na tabela | Resultado |
|---|---|
| ativo (não revogado, não vencido) | **rotação normal** (como hoje): revoga T0 com `ROTACAO`, grava o sucessor `T1`, devolve o par |
| revogado por **ROTACAO**, **dentro da janela** (`revogado_em >= agora - janela`), **sem reaproveitamento anterior**, e o **sucessor T1 ainda ativo** (nunca usado) | **REAPROVEITAMENTO**: marca T0 como reaproveitado, revoga T1 com o motivo `REAPROVEITAMENTO`, emite **T2**, grava T1→T2, devolve o par de T2 |
| revogado por **ROTACAO**, **fora da janela** | **REUSO** (D134): revoga tudo, sobe a versão, 401 |
| revogado por **ROTACAO**, dentro da janela, mas **já reaproveitado** (segunda vez) | **REUSO** (D134) |
| revogado por **ROTACAO**, dentro da janela, mas o **sucessor já foi usado** (revogado por ROTACAO ou por REAPROVEITAMENTO) | **REUSO** (D134): o cliente legítimo já seguiu em frente; quem repete T0 é suspeito |
| revogado por **REAPROVEITAMENTO** (é o T1 que um reaproveitamento substituiu por T2), **mesmo dentro da janela** | **REUSO** (D134, Q10): "token já substituído por reaproveitamento". Não é elegível a novo reaproveitamento |
| revogado por **ROTACAO**, dentro da janela, e o sucessor foi revogado por **LOGOUT, TROCA_SENHA, REUSO ou EXCLUSAO** | só **401** (sem revogação em massa; a sessão foi encerrada de propósito) |
| revogado por LOGOUT, TROCA_SENHA, REUSO, EXCLUSAO | só **401** (como hoje) |
| desconhecido ou vencido | só **401** (como hoje) |
| janela configurada como `0` | o reaproveitamento **desliga**: tudo o que não é rotação normal segue a D134 (como hoje) |

**Por que "o filho ainda não usado"?** É o que separa os casos legítimos dos suspeitos. Resposta perdida: o cliente nunca recebeu T1, então T1 nunca foi usado. Duas abas: a aba B repete T0 **antes** de alguém usar T1. Se alguém já usou T1 (T1 virou ROTACAO), a sessão legítima já passou de T0, e repetir T0 é o padrão de roubo: revoga tudo.

**Por que "uma só vez" por token?** Limita o dano: um portador de T0 consegue **uma** reaproveitamento, e depois disso qualquer outra apresentação de T0 derruba tudo. (Recomendo uma; **Q3** discute duas.)

### B4. O que o reaproveitamento faz, na mesma transação (ordem de locks fixa: T0, depois T1, depois insere T2)

1. `UPDATE ... SET reaproveitado_em = agora WHERE jti = T0 AND motivo_revogacao = 'ROTACAO' AND reaproveitado_em IS NULL AND revogado_em >= :limiteDaJanela AND substituido_por_jti IS NOT NULL` → exige **1** linha (só um dos concorrentes ganha).
2. `UPDATE ... SET revogado_em = agora, motivo_revogacao = 'REAPROVEITAMENTO', substituido_por_jti = :jtiDeT2 WHERE jti = T1 AND revogado_em IS NULL AND expira_em > agora` → exige **1** linha (o filho ainda ativo).
3. Emite o par (T2) e insere a linha de T2.
4. Se o passo 1 ou o 2 afetou 0 linhas: **rollback** e decide pela tabela B3 (REUSO ou só 401), **fora** da transação, como o `AuthService.refresh` já faz para não desfazer a revogação em massa.

A rotação normal passa a gravar `substituido_por_jti` de T0 no mesmo `UPDATE` que revoga T0 (hoje o par é emitido depois do UPDATE; passa a ser emitido antes, para o jti de T1 já ser conhecido).

### B5. O access token do par antigo
**Não muda.** O access é sem estado (o servidor só confere assinatura, validade e a `versao` do usuário), então os access A0 e A1 continuam valendo até vencer (no máximo 15 min), **como já acontece em toda rotação hoje**. O reaproveitamento não revoga access. O que derruba todos os access é só o incremento de `versao_token` (REUSO, troca de senha, exclusão). A janela **não** amplia o dano do roubo de um access: ele já vale 15 min. O que ela amplia é o roubo de um **refresh**, tratado em C.

---

## C. Análise de ameaça

### C1. O que a janela enfraquece
Hoje, reapresentar um refresh rotacionado é **sempre** um alarme (revoga tudo). Com a janela, durante 30 s depois de cada rotação, **um** reaproveitamento deixa de ser alarme. Se um atacante obtém T0 (roubo em trânsito, XSS que leu o IndexedDB no instante da rotação, log vazado) **e** o usa dentro da janela **e** o filho ainda não foi usado pelo legítimo, ele recebe um par válido (T2) sem disparar o alarme.

### C2. Como limitar (todas na proposta)
| Limite | Efeito |
|---|---|
| **Mesma conta** | o claim `sub` do T0 precisa ser o `usuario_id` da linha (já é, pela busca do usuário ativo e pela `versao`); nada cruza contas |
| **Mesma cadeia** | só vale o **sucessor imediato** (`substituido_por_jti`): não se salta de uma cadeia para outra, e linhas anteriores à migration (sem sucessor) **não** qualificam |
| **Uma só vez por token** | `reaproveitado_em` é gravado por `UPDATE` condicional: só um concorrente ganha, o seguinte é REUSO |
| **Uma janela por rotação** | a janela começa no `revogado_em` de T0 (o instante da rotação) e **não** desliza |
| **Filho ainda não usado** | se o legítimo já usou T1, repetir T0 é REUSO |
| **Um só filho vivo** | o reaproveitamento **revoga** T1 ao emitir T2: nunca existem dois ramos ativos |
| **Janela curta e configurável** | 30 s por padrão; valor `0` desliga (volta ao comportamento atual sem deploy de código); teto validado na subida (por exemplo 2 min) |
| **Detecção** | ver C3 |

### C3. O roubo dentro da janela continua detectável (a corrida), CORRIGIDO pela Q10
**O que o plano original dizia estava otimista.** Ele deixava o T1 revogado por um reaproveitamento ser, ele mesmo, reaproveitável dentro da própria janela. Assim atacante e legítimo podiam se alternar, cada um reaproveitando o token que o outro acabou de revogar, e a corrida deixava de ser detectável.

**Regra aprovada (Q10):** o token revogado POR UM REAPROVEITAMENTO (o T1 que foi substituído por T2) NÃO é elegível a reaproveitamento. Apresentá-lo é REUSO (D134, revoga tudo).

Com isso, nas duas ordens possíveis quem chega em segundo derruba a conta inteira:
- **O atacante reaproveita T0 primeiro** (recebe T2; T1 fica revogado por REAPROVEITAMENTO). Quando o legítimo apresenta T1: T1 não é elegível, então é REUSO e revoga tudo, inclusive o T2 do atacante.
- **O legítimo usa T1 primeiro** (rotação normal, T1→T1'). Quando o atacante reapresenta T0, o sucessor T1 **já foi usado**: REUSO, revoga tudo.
- **O atacante reaproveita T0 e o legítimo não volta** (por exemplo, o aparelho dele ficou offline): o atacante fica com a sessão até o legítimo apresentar T1 (que cai em REUSO) ou o refresh vencer. O roubo dura, no máximo, a vida do access que o atacante recebeu (15 min) mais o que ele conseguir renovar enquanto o legítimo não reaparece. **Este é o risco que a janela abre**, e só existe se o atacante agir nos 30 s seguintes a uma rotação **e** o legítimo não tiver usado T1 antes.

**Custo aceito:** duas abas sem coordenação, em que a aba que segurava T1 volta depois de a outra ter reaproveitado, caem em REUSO e derrubam a conta. O front serializa o refresh com Web Locks (releitura do IndexedDB) justamente para isso.

### C4. O que não muda
Roubo **depois** da janela: continua REUSO. Roubo de T0 **depois** de o legítimo ter usado T1: continua REUSO. Roubo de um refresh **ainda ativo** (T1 não rotacionado): como hoje, sem detecção (o atacante rotaciona primeiro e o legítimo cai no REUSO: o alarme é do lado do legítimo, como hoje).

### C5. O que não resolve (para não prometer demais)
- Uma **queda de rede mais longa que a janela**: o cliente repete T0 depois de 30 s e é REUSO. **Regra do front** (já no plano da Sprint 4): não repetir um refresh de resultado desconhecido depois de `janela - margem` (por exemplo 20 s, contando do primeiro envio); passado isso, ir ao login **sem** reapresentar T0 (a fila local e a prova sobrevivem ao login). Isso evita que um timeout longo vire revogação em massa.
- **Dois aparelhos** com o mesmo T0 (cópia de sessão) são indistinguíveis de um roubo: não é caso legítimo.
- O IP não é critério (o proxy confiável é do Módulo 17).

---

## D. Mudanças de modelo

### D1. Migration V17 (aditiva, sem reescrever dado) [proposta]
```
ALTER TABLE refresh_token
    ADD COLUMN substituido_por_jti BINARY(16) NULL,       -- o sucessor direto desta rotação (jti, nunca o token)
    ADD COLUMN reaproveitado_em    DATETIME(3) NULL,      -- quando o reuso na janela foi concedido (uma vez)
    ADD CONSTRAINT ck_refresh_token_reaproveitado CHECK (reaproveitado_em IS NULL OR motivo_revogacao = 'ROTACAO');
-- (Q10) e o CHECK dos motivos passa a aceitar o novo valor REAPROVEITAMENTO: DROP CHECK + ADD CHECK com a lista ampliada.
```
- Sem índice novo: a busca é por `jti` (único) e o filho também. Sem `NOT NULL` (as linhas antigas ficam nulas e **não qualificam** para a janela, o que é seguro).
- **A D133 continua valendo:** só jtis. O sucessor é um jti.
- O `reaproveitado_em` é, ao mesmo tempo, o **registro persistente do evento** ("quantos reaproveitamentos por dia?" é um `COUNT` por data), sem tabela nova.
- A limpeza de vencidas (D137) não muda: a linha com `substituido_por_jti` some junto com a vencida há mais de 1 dia.

### D2. Entidade e repositório
- `RefreshToken`: dois campos novos (`substituidoPorJti`, `reaproveitadoEm`) e getters; o resto igual (ainda só `UPDATE` condicional, nunca "ler, mudar e salvar").
- `RefreshTokenRepository`: `revogarPorRotacao(jti, agora, sucessor)` (substitui o uso de `revogarSeAtivo` na rotação), `reaproveitarSeNaJanela(jti, agora, limite)` e `revogarSucessorSeAtivo(jti, agora, novoSucessor)`; `findByJti` continua.
- **(Q10, corrige o plano original)** O conjunto de motivos ganha **`REAPROVEITAMENTO`** (`ROTACAO`, `LOGOUT`, `REUSO`, `TROCA_SENHA`, `EXCLUSAO`, `REAPROVEITAMENTO`): é o motivo do T1 que um reaproveitamento substituiu. Só `ROTACAO` e `REAPROVEITAMENTO` contam como "já rotacionado" para a regra do REUSO (D134). O `reaproveitado_em` fica no T0 (que continua `ROTACAO`), e o motivo `REAPROVEITAMENTO` fica no T1: cada reaproveitamento aparece uma vez em cada coluna.

### D3. Configuração
`app.sessoes.janela-de-reaproveitamento` (`Duration`, padrão `PT30S`, mínimo `PT0S` = desligado, máximo validado na subida, **sem** valor secreto). Falha cedo com mensagem clara se estiver fora da faixa (princípio 6 do playbook).

---

## E. Impacto

| Área | O que muda |
|---|---|
| **Contrato, D49** | refinada: o reuso de refresh rotacionado **não** revoga tudo **dentro da janela**, com as condições de B3 |
| **D133** | a tabela também guarda o jti do sucessor e o instante do reaproveitamento (ainda sem token) |
| **D134** | o reuso só revoga tudo fora da janela, no segundo reaproveitamento ou com o filho já usado |
| **D135, D136, D139** | **sem mudança**: logout revoga só o refresh enviado; a versão do token continua conferida no refresh (claim `versao` igual ao do usuário); troca de senha e exclusão revogam em massa e sobem a versão |
| **Seção 3 (auth)** | o texto de `POST /auth/refresh` (hoje: "o refresh usado é invalidado; reusar um refresh já ROTACIONADO dá 401 e revoga todos"): acrescenta a exceção da janela; `TOKEN_INVALIDO` continua para os 401 |
| **Seção 11** | o risco (a) do ciclo de vida do token passa a "mitigado pela janela, com os limites de C5"; novas limitações |
| **OpenAPI e instantâneo** | a descrição do `POST /auth/refresh` muda: o **instantâneo `etec/docs/openapi.json` é atualizado no mesmo PR** (D225), e o job `web` regenera o cliente |
| **Postman** | a coleção `auth` ganha casos: reaproveitamento dentro da janela (200), segundo reaproveitamento (401 e revogação em massa), reuso depois da janela. O reuso depois da janela exige esperar 30+ s ou rodar a aplicação com `janela-de-reaproveitamento` menor (o roteiro da coleção usa `PT3S`) |
| **Limite de tentativas (D128)** | **sem mudança**: o `POST /auth/refresh` já conta no limite por origem (120 por minuto) e o reaproveitamento é uma chamada como outra qualquer. Não proponho bucket novo: o reaproveitamento já é limitado a uma vez por token, e pedir T0 de novo depois disso derruba tudo |
| **Eventos e logs** | hoje o `AuthService` não registra nada. Proposta: um log `INFO` por reaproveitamento (`"Refresh reaproveitado na janela"`, com o id interno do usuário e o atraso em ms, **sem** jti, token nem e-mail) e um `WARN` por REUSO com o motivo (`janela vencida`, `já reaproveitado`, `filho já usado`), também sem dado sensível. O `reaproveitado_em` na tabela é o registro persistente (D1). **Não** crio tabela de eventos de auth nesta fatia |
| **Front (Sprint 4)** | a regra de C5 (não repetir refresh de resultado desconhecido depois de `janela - margem`); renovação única entre abas continua (Web Locks) e passa a ser apoio, não a única defesa |
| **Testes existentes** | dois mudam por contrato: ver F4 |

---

## F. Testes

### F1. Unitários (Mockito, `SessaoService`/`AuthService`): a tabela B3 inteira
Um teste por linha da tabela: rotação normal; reaproveitamento válido (revoga T1, emite T2, grava T1→T2); fora da janela; segunda vez; sucessor já usado; sucessor revogado por logout/troca de senha; desconhecido; vencido; janela `0`; refresh sem sucessor (linha antiga). Mais: **a fronteira do relógio** (`janela - 1 ms`, exatamente a janela, `janela + 1 ms`) com um `Clock` fixo, e a validação da propriedade (negativa, acima do teto).

### F2. Integração no MySQL real (contexto próprio com o relógio de teste: `AppDeLimite` + `RelogioDeTeste`, que já muda o relógio da aplicação **e** o do JWT)
- reaproveitamento a 0 s, 29 s e 30 s depois da rotação (200) e a 31 s (401 e revogação em massa);
- o novo par é **diferente** do primeiro; depois do reaproveitamento, o primeiro filho (T1) está revogado por **REAPROVEITAMENTO**: apresentá-lo é **REUSO** (revoga tudo), **dentro ou fora** da janela (Q10). É a corrida de C3, provada nas duas ordens (o atacante reaproveita T0 e depois o legítimo apresenta T1; o legítimo usa T1 e depois o atacante reapresenta T0) e com o sucessor já usado;
- o access do par antigo continua valendo até vencer, e a `versao_token` **não** sobe no reaproveitamento (sobe só no REUSO);
- depois do reaproveitamento, o `usuario` tem **um** refresh ativo (a contagem `contarAtivos`);
- o log não traz jti, token, e-mail nem senha (varredura do log capturado);
- `reaproveitado_em` e `substituido_por_jti` gravados como esperado; linha antiga (sem sucessor) não qualifica;
- **migration V17** (`MigracaoV17IntegracaoTest`, no molde da V11): colunas, o CHECK violado por `INSERT` direto (reaproveitado sem ser ROTACAO), dados antigos intactos.

### F3. Concorrência no MySQL real
- **dois reaproveitamentos simultâneos** do mesmo T0 (N threads, vários rodadas): **exatamente um** ganha; os demais viram REUSO; estado final consistente (a conta toda revogada se houve perdedor);
- **reaproveitamento × rotação legítima de T1** ao mesmo tempo (a ordem de locks é T0, T1, e o legítimo trava T1): sem estado parcial; um 503 `RECURSO_OCUPADO` por deadlock é aceitável **se bem formado** e a repetição resolve (o padrão da D176 e da chore do 503);
- **reaproveitamento × logout** de T1: ou o reaproveitamento vence e T1 já estava revogado por logout (401, sem revogação em massa), ou perde;
- **duas abas** (duas threads com o mesmo T0) e **três** (o terceiro cai no REUSO, comportamento documentado);
- invariantes conferidos no banco no fim de cada rodada: no máximo **um** refresh ativo por cadeia, `reaproveitado_em` só em linha ROTACAO, nenhum sucessor órfão.

### F4. Testes existentes que mudam por contrato (peço aprovação, como na inversão do 401/403)
1. `SessaoIntegracaoTest.deve_dar_401_no_refresh_ja_usado`: o refresh já usado, apresentado **de novo logo depois** (dentro da janela), agora **reaproveita**. O teste passa a usar a janela `PT0S` no contexto compartilhado (**Q4**), mantendo exatamente a semântica de hoje; o comportamento novo é provado nos testes novos.
2. `SessaoIntegracaoTest.deve_deixar_exatamente_um_de_dois_refresh_simultaneos_ganhar_e_o_perdedor_dispara_a_revogacao_em_massa`: com a janela ligada o perdedor da corrida **recebe um par** (e o estado final tem um refresh ativo). O teste continua com a janela `PT0S` (prova a D134 pura) e ganha um **gêmeo** com a janela ligada que prova o novo desfecho.
- Nenhum teste é removido nem enfraquecido: os dois continuam exigindo o comportamento da D134 **sob a janela desligada**, que é uma configuração suportada, e o desfecho novo ganha teste próprio.

### F5. Sabotagens (só valem se o teste CERTO falhar; `clean`; sem "Unresolved compilation"; restaurar e `cmp`)
| Sabotagem | Deve cair |
|---|---|
| janela maior que a configurada (`<=` no lugar de `<`, ou `+1 s`) | fronteira do relógio (F1 e F2) |
| sem a exigência de "filho ainda ativo" | teste do sucessor já usado → REUSO |
| sem o `UPDATE` condicional de "uma só vez" (lê e grava) | a corrida de dois reaproveitamentos (F3) |
| reaproveitamento **sem** revogar T1 (dois filhos vivos) | invariante "um refresh ativo" |
| reuso fora da janela **sem** revogar em massa | teste de 31 s |
| reaproveitamento revogando em massa (como hoje) | o teste novo de 0 s |
| `substituido_por_jti` não gravado na rotação | reaproveitamento válido |
| janela `0` não desliga | teste da janela desligada |
| logar o jti ou o token | varredura do log |
| reaproveitar refresh de **outro** usuário (sem conferir `usuario_id`) | teste de conta cruzada |
| reaproveitar refresh revogado por LOGOUT | teste do logout |

---

## G. Estimativa por etapa (minutos de relógio; do projeto: fatias de segurança levam duas suítes completas, ~15 min, mais ~5 min de CI)

| # | Etapa | Faixa |
|---|---|---|
| 0 | Aprovar o plano e responder Q1 a Q8 | com você |
| 1 | Migration V17, entidade, repositório, propriedade e validação da subida | 35 a 55 |
| 2 | Lógica da rotação e do reaproveitamento (`SessaoService`, `AuthService`), log sem dado sensível | 50 a 80 |
| 3 | Testes unitários (tabela B3 e o relógio) | 30 a 45 |
| 4 | Testes de integração com o relógio de teste e a migration | 45 a 70 |
| 5 | Testes de concorrência no MySQL real | 40 a 65 |
| 6 | Ajuste dos dois testes existentes (F4) e da propriedade do contexto compartilhado | 15 a 25 |
| 7 | Contrato (D49, D133 a D136, seções 3 e 11, decisões novas), OpenAPI e **instantâneo**, Postman, `memoria.md` | 35 a 55 |
| 8 | Sabotagens (11 acima, cada uma com `clean`) | 45 a 70 |
| 9 | Duas suítes completas (a do meio com `-Dsurefire.runOrder=reversealphabetical`), commit, push, PR, CI | 40 a 55 |
| | **Total** | **335 a 520 (5,5 a 8,5 horas)** |

**Paradas:** depois da etapa 1 (a migration, que não se edita depois de aplicada: D133/regra do projeto), depois da etapa 5 (a lógica e as concorrências provadas), e no PR (segurança: a suíte completa várias vezes, a regra do `CLAUDE.md`).

**O que faria estourar:** os testes de concorrência (a ordem de locks T0, T1; deadlock vira 503 e precisa ser aceito só se bem formado); o relógio de teste (`AppDeLimite` abre contextos por teste: o custo é de cerca de 10 s cada); a reordenação "emitir antes de revogar" na rotação normal (toca o caminho mais usado da autenticação).

### Riscos
| Risco | Mitigação |
|---|---|
| Janela vira porta de roubo | limites de C2; janela `0` desliga sem deploy; log e `reaproveitado_em` para monitorar a taxa |
| Mudar a rotação normal quebra o login | a rotação normal só ganha a gravação do sucessor; toda a suíte de sessão roda no meio |
| Deadlock no reaproveitamento × rotação do filho | ordem de locks fixa; 503 bem formado aceito; teste de corrida |
| Linhas antigas sem sucessor | **não** qualificam (seguro); a janela de 30 s deixa de importar logo após o deploy |
| Relógio entre instâncias | a janela usa o instante gravado no banco por quem rotacionou; NTP continua no checklist do Módulo 17 |
| O front repetir T0 depois da janela | regra de C5 no front |

---

## Dúvidas (cada uma com a minha recomendação)

- **Q1. O que o reuso na janela devolve?** (A) par novo, filho do mesmo; (B) o mesmo par; (C) 401 sem revogação em massa. **Recomendo (A)**, com os limites de C2. (B) viola a D133 (reconstruir o token) e cria um oráculo; (C) deixa o aluno sem sessão no meio da prova.
- **Q2. Tamanho da janela:** 30 s fixos por padrão, configurável de `PT0S` a um teto (sugiro 2 min). **Recomendo 30 s** e o teto de 2 min na validação da subida; `PT0S` desliga.
- **Q3. Quantos reaproveitamentos por token?** Um (recomendado) ou dois. Com dois, três abas simultâneas passam, mas um atacante ganha uma segunda chance. **Recomendo um**; o front com renovação única entre abas torna o terceiro caso raro.
- **Q4. Propriedade nos testes:** deixar a janela em `PT0S` no `application.yml` **de teste** (os dois testes de reuso existentes seguem provando a D134 pura) e ligá-la só nos contextos dedicados (`AppDeLimite`), ou ligar nos dois e reescrever os testes existentes? **Recomendo `PT0S` no teste compartilhado**, mantendo os testes atuais intactos, e um teste de **configuração** que confira o padrão de **produção** (`PT30S`) no `application.yml` principal.
- **Q5. Condição do "filho ainda não usado":** é a regra que torna o roubo detectável (C3). **Recomendo manter.** A alternativa (permitir mesmo com o filho usado) é mais permissiva e **não** recomendo.
- **Q6. Observabilidade:** `INFO` por reaproveitamento e `WARN` por REUSO (sem jti, token, e-mail), mais o `reaproveitado_em` na tabela, **sem** tabela de eventos nova nesta fatia? **Recomendo sim**; uma tabela de eventos de auth fica para quando houver conta com exclusão e auditoria (LGPD).
- **Q7. Linhas anteriores à V17 (sem sucessor):** não qualificam para a janela (seguro). **Recomendo assim**; o custo é zero porque a janela dura 30 s.
- **Q8. Escopo no front e no Postman:** a regra de C5 (parar de repetir um refresh depois de `janela - margem`) entra na fatia 2 do front, e a coleção `auth` ganha os casos novos nesta fatia, com a aplicação rodando em `PT3S` só para o caso "depois da janela". **Recomendo sim.**
- **Q9. Prioridade:** isto é a **fatia 0b**, antes da fatia 1 do front (o esqueleto do `web/`), ou em paralelo, depois da fatia 2 (autenticação do front), que é quem sente o problema? **Recomendo antes da fatia 2** (a autenticação do front já nasce contando com a janela) e **depois** da fatia 1 (o esqueleto não depende dela), para não atrasar o CI do `web/`.
