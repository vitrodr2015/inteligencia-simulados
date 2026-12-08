# Plano da fatia 5: fila de respostas em IndexedDB, uma aba por prova e retomada

Estado: **APROVADO** (as 12 respostas estão na tabela abaixo; onde o texto das seções 1 a 11 diverge delas, vale a tabela e a divisão ajustada). A **5a**, a **5b** (D270) e a **5c** (D272 a D274, fechando a D275) estão implementadas: **a fatia 5 (fila offline) está COMPLETA**.

### Respostas às 12 perguntas (aplicadas)

| #   | Decisão                                                                                                                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Persistir SÓ as pendentes (confirmou: apaga o registro, comparando a `sequencia`).                                                                                                                                                                                                               |
| 2   | (5c) Entrar OUTRA conta apaga a fila da anterior, antes de qualquer leitura; perda de sessão por expiração NÃO apaga. Na 5a o carregamento lê SÓ o prefixo da conta atual e trata o resto como lixo.                                                                                             |
| 3   | (5c) Logout com não enviadas pergunta antes.                                                                                                                                                                                                                                                     |
| 4   | `validaAte = prazoEm + 10 min`.                                                                                                                                                                                                                                                                  |
| 5   | **Sem Web Locks: NÃO há fallback por batimento nem por canal** (diverge da seção 3). É assunto da 5b: sem `navigator.locks` a prova funciona sem a proteção de aba única, e isso fica documentado.                                                                                               |
| 6   | Upgrade bloqueado: esperar até 5 s com "Feche as outras abas do Simulados ETEC para continuar", depois memória com o aviso de falha. NUNCA apagar o banco.                                                                                                                                       |
| 7   | Aviso fixo quando o armazenamento falha, em `role="status"`: "As respostas não ficarão guardadas se você fechar esta página."                                                                                                                                                                    |
| 8   | Escrita antes do envio COM LIMITE: memória na hora; gravação em lote (no máximo uma transação por ~50 ms); o PUT só sai depois da gravação, MAS se ela não terminar em 1000 ms o PUT sai assim mesmo e o aviso liga. Também grava ao `pagehide` e ao `visibilitychange` oculto (melhor esforço). |
| 9   | Marcas de revisão persistidas em store separado (mesma validade).                                                                                                                                                                                                                                |
| 10  | (5c) Aviso "N respostas não foram enviadas a tempo" ao reabrir encerrada.                                                                                                                                                                                                                        |
| 11  | (5c) Rodada de reenvio por `online`/`visibilitychange`.                                                                                                                                                                                                                                          |
| 12  | Três sub-fatias, cada uma com PR, relatório e PARADA, na divisão ajustada abaixo.                                                                                                                                                                                                                |

### Divisão ajustada (diverge do texto da seção 1)

- **5a (feita):** v2 do banco com `fila` e `marcas`; `abrirBanco` (uma conexão por aba, dividida com a sessão); `armazenamentoDaFila`; fila persistente com escrita antes do envio e compara-e-apaga; **carregar do disco ANTES do primeiro GET (retomar)**; aviso de falha com queda para memória; marcas persistidas; descartar em silêncio a fila (registros e marcas) de uma tentativa que o GET mostra encerrada, guardando em memória a contagem para a 5c.
- **5b (feita, D270):** uma aba por prova (Web Locks, segunda aba informa e assume sozinha; sem fallback). Decisões da 5b, que mandam sobre o texto da seção 3:
  - A posse mora na CASCA da tela, antes de ler o disco e de qualquer GET. Lock `prova:<contaId>:<tentativaId>`; primeiro `request` com `ifAvailable`, depois uma fila de pedidos CANCELÁVEL (`AbortController`): liberar e desmontar cancelam o pedido e soltam o lock.
  - A segunda aba mostra, em `role="status"`: "Esta prova já está aberta em outra aba ou janela. Feche a outra para continuar aqui." e o link "Voltar para as provas"; não lê a fila nem as marcas, não faz GET, não monta contador nem fim do tempo e não envia nada. Ao assumir, faz a carga normal (disco, depois GET), anuncia "Esta aba assumiu a prova" (`role="status"`) e põe o foco no título.
  - O lock é solto: ao desmontar, ao trocar de conta ou de tentativa, no logout, na perda de sessão e quando a TELA FINAL aparece (assim uma segunda aba que esperava vê "Esta tentativa já terminou" em vez de ficar presa). StrictMode não vaza nem duplica lock. Sem `contaId` conhecido não se pede lock.
  - **SEM `navigator.locks` a prova funciona sem proteção e SEM aviso para o aluno** (só documentado). Não há fallback por canal nem por batimento, nem botão para roubar o lock. A segurança dura continua sendo o servidor (PUT idempotente, última escolha vence).
  - **Aba dona congelada pelo navegador segurando o lock:** risco aceito até a fatia 8 (não há liberação por tempo oculto).
  - Em memória, a fila persistente também guarda os NÚMEROS das questões descartadas de uma tentativa encerrada (`numerosDescartados()`), para a mensagem da 5c.
- **5c (feita, D272 a D274 e o fechamento da D275):** reenvio por `online`/`visibilitychange`, `naoContada` persistido, limpeza ao sair da tela final, logout com pergunta, troca de conta apaga a anterior, aviso "N respostas não foram enviadas a tempo". Decisões da 5c, que mandam sobre o texto das seções 5 a 8:
  - **Reenvio (D272):** uma rodada de `tentarAgora()` por evento `online` e por `visibilitychange` visível, com intervalo mínimo de 1 s (rajada não vira laço); `offline` só informa (adianta o aviso "Sem conexão") e não para nada, porque `navigator.onLine` é só uma dica; nenhuma rodada antes do `retomar` nem com a fila encerrada ou descartada; conta conferida em cada envio.
  - **`naoContada` persistido (D273):** ao encerrar, o que não está confirmado vira `naoContada` também no disco; registros e marcas da tentativa são apagados ao SAIR de verdade da tela final (o link ou a saída da rota; nunca ao montá-la, por causa do StrictMode) ou por validade. Só o que veio do disco é descartado quando o GET mostra "encerrada": o GET relido depois de a própria fila encerrar não apaga o que ela gravou.
  - **Mensagem (D273):** ao reabrir uma tentativa encerrada com respostas não enviadas no disco, o aviso "Esta tentativa já terminou" diz uma vez "N respostas não foram enviadas a tempo e não foram contadas (questões 2, 5 e 7)." (N = 0: nada).
  - **Logout (D274):** com respostas `pendente` (de todas as tentativas da conta) pergunta em linha ("Você tem N respostas ainda não enviadas. Se sair agora, elas serão perdidas.", com "Voltar" e "Sair e perder"); sem pendentes desloga sem perguntar; falha de leitura não bloqueia; o lote em memória é gravado antes de contar; `encerrada` de outra aba não pergunta. A decisão mora em `sairDaConta`.
  - **Outra conta (D274):** quem executa `entrar()`, depois do GET /me, apaga a fila de TODAS as outras contas antes de qualquer leitura da nova conta; a perda de sessão por expiração NÃO apaga.
  - **Quem apaga (D274):** limpezas automáticas de uma tentativa só pela aba dona; validade e conta diferente são globais; ações explícitas e a entrada de outra conta apagam de qualquer aba; a segunda aba nunca apaga.
  - **Abertura do app (D275):** uma vez por carga de página: apaga o vencido; com sessão, também o de conta diferente; sem sessão, só o vencido.
  - **Dúvidas da 5b aplicadas:** o foco vai para o h1 enquanto carrega e, depois, UMA vez para o título da questão; a tela da segunda aba tem o título "Prova aberta em outra aba"; o aviso "Esta aba assumiu a prova" some quando a tentativa já terminou; o `aoEncerrar` do hook fica; aba dona congelada: espera o teste real (fatia 8).

### Acréscimos (riscos e limites registrados na 5a)

- **Limite de 1 s na gravação** e **gravação ao `pagehide`**: a escrita antes do envio nunca segura a prova por um IndexedDB pendurado, e o lote que ainda esperava os ~50 ms é gravado ao sair da página (melhor esforço, sem esperar).
- **Risco aceito: a pendente velha no disco que vence o servidor.** Uma escolha pendente que ficou no disco é reenviada ao retomar mesmo que, nesse meio tempo, a resposta daquela questão tenha sido mudada em outro aparelho: o servidor guarda a última que chegar (D5). A conferência da D265 (ao abrir "Finalizar prova") continua avisando diferenças, e pendente nunca conta como diferença. O mesmo vale para um PUT que uma página já fechada deixou em voo e que chega depois do da página nova (o navegador em geral o cancela; o servidor é a última palavra).
- **Aba dona congelada pelo navegador (para a fatia 8):** sem a proteção de aba única (5b), uma aba em segundo plano que o navegador congela ou estrangula pode voltar depois com uma tela velha; só o navegador real prova esse comportamento.
- **Sem fallback sem Web Locks na 5b:** sem `navigator.locks` a prova funciona sem a proteção de aba única; o servidor continua protegendo os dados (PUT idempotente, última escolha vence).
- **O estado `naoContada`** já existe no tipo do registro (para a 5c), mas a 5a só grava `pendente`.
- A propriedade da 5a (semente 20261211) tratou o PUT em voo de uma página que morre (recarregar ou trocar de conta) como "chega ou se perde antes da próxima página": a ordem entre páginas diferentes não é garantida pelo cliente.

Texto original do plano (escrito antes das respostas). Escrito depois de ler: `filaEmMemoria.ts`, `FilaDeRespostas.ts`, `resultadoDoEnvio.ts`, `useFilaDeRespostas.ts`, `useFimDoTempo.ts`, `fimDoTempo.ts`, `Prova.tsx`, `TelaDaProva.tsx`, `sessao/armazenamento.ts`, `sessao/bloqueio.ts`, `sessao/canal.ts`, `sessao/gerente.ts` e `sessao/instancia.ts`.

**Escopo (decidido):** persistir em IndexedDB a fila de respostas, reenviar quando a rede volta, UMA aba por prova e retomar depois de recarregar. **Fora de escopo:** service worker (fatia 7): recarregar SEM rede continua impossível até lá; recarregar COM rede e fila persistida deve funcionar. Nada de token, e-mail, nome, gabarito ou explicação no IndexedDB: só ids públicos (UUID), letras (ou null), marcas e carimbos de tempo. Sem `tempoGastoMs` (D24 pendente). A rota continua NÃO pronta para alunos reais até as fatias 6 a 8 e a decisão de LGPD/menores.

---

## 1. Estimativa (minutos de MÁQUINA)

A 4d foi estimada em 62 e custou 79 (+27%): as sabotagens refeitas (3 de 12) e as esperas de CI pesaram. Por isso a conta abaixo já inclui 1 sabotagem refeita por sub-fatia, 2 rodadas de `verificar`, a espera do CI e o relatório.

| Sub-fatia                                                                                                     | Código | Testes | Sabotagens (4 refeitas contadas) | `verificar` 2x, PR, CI, relatório | Total                                    |
| ------------------------------------------------------------------------------------------------------------- | ------ | ------ | -------------------------------- | --------------------------------- | ---------------------------------------- |
| **5a** camada de armazenamento (`fake-indexeddb`), fila persistente, hook, aviso de falha, marcas persistidas | 14     | 14     | 7                                | 8                                 | **~43**                                  |
| **5b** uma aba por prova (Web Locks, fallback, tela da segunda aba)                                           | 9      | 10     | 6                                | 8                                 | **~33**                                  |
| **5c** retomar depois de recarregar, rede volta, fim do tempo com fila, logout, troca de conta e limpezas     | 13     | 14     | 7                                | 9                                 | **~43**                                  |
| API real (sem navegador) e docs                                                                               |        |        |                                  |                                   | incluídos nas três                       |
| **Total**                                                                                                     |        |        |                                  |                                   | **~119 min** (3 PRs, cada um com PARADA) |

Cada sub-fatia termina com **PARADA**: PR contra a `develop`, relatório e espera da sua revisão. A 5b e a 5c só começam depois do merge da anterior.

---

## 2. Esquema do IndexedDB (migração v2 do banco `simulados-etec`)

O banco é o mesmo da sessão (`NOME_DO_BANCO`, hoje `VERSAO_DO_BANCO = 1`, store `sessao`). A v2 cria dois stores e **não toca** em `sessao`.

```
simulados-etec  (v2)
  sessao   (v1, inalterado)   chave "atual"  -> { refreshToken, atualizandoDesde, contaId? }
  fila     (NOVO)             chave "<contaId>:<tentativaId>:<questaoId>"
             -> { contaId, tentativaId, questaoId,
                  alternativa: string | null,      // letra A-E, ou null = deixada em branco
                  sequencia: number,               // cresce a cada escolha desta questão (a última vence)
                  estado: 'pendente' | 'naoContada',
                  atualizadoEm: number,            // ms, relógio de parede (só para limpeza e diagnóstico)
                  validaAte: number }              // ms: prazoEm + margem
  marcas   (NOVO)             chave "<contaId>:<tentativaId>"
             -> { contaId, tentativaId, questaoIds: string[], atualizadoEm, validaAte }
```

- **Só o que ainda NÃO foi confirmado pelo servidor** fica em `fila` (`pendente`). Confirmou: o registro é apagado (compara-e-apaga: só se a `sequencia` do registro ainda for a que foi enviada; se o aluno mudou a escolha no meio, o registro fica). `naoContada` só existe depois do encerramento (seção 6). Recomendação e alternativa na pergunta 1.
- **Coalescência:** a chave é por questão, então há no máximo UM registro por questão por tentativa e `put` substitui. A última escolha vence, como hoje na memória (`sequenciaDeEnvio`). `sequencia` persistida garante que, depois de recarregar, uma resposta de PUT velha não confirme uma escolha nova.
- **Marcas de revisão em store SEPARADO:** marcar uma questão **nunca** cria registro em `fila` (uma marca não é uma resposta pendente, não é enviada e não bloqueia o finalizar).
- **Sem índices.** Os registros de uma tentativa se leem por intervalo de chave (`IDBKeyRange.bound("<c>:<t>:", "<c>:<t>:￿")`), os de uma conta por prefixo `"<c>:"`. Poucas dezenas de registros por aluno: índice não se paga.
- **Validação na leitura:** como já é feito com a sessão (`ehSessaoValida`), um registro com forma errada (campo faltando, letra fora de A-E, tipo errado) é descartado e apagado, nunca reaproveitado.
- **Nunca no banco:** token, e-mail, nome, gabarito, explicação, enunciado, `tempoGastoMs`.

### Migração v1 para v2

`atualizarEsquema(db, versaoAntiga)`: `if (versaoAntiga < 2) { db.createObjectStore('fila'); db.createObjectStore('marcas'); }`. O upgrade só cria; não apaga nem reescreve `sessao`. **Teste de upgrade:** abre um banco v1 cru (com `idb`, versão 1, só `sessao`), grava uma sessão com `contaId`, abre com o código novo (v2) e confere que (a) a sessão lê igual byte a byte, (b) `fila` e `marcas` existem e estão vazios, (c) abrir de novo não refaz nada, (d) um registro de sessão estragado continua sendo apagado como hoje.

### Conexão compartilhada

Hoje `criarArmazenamento` abre a conexão sozinho. A 5a extrai `abrirBanco(nome)` (uma conexão por aba, `blocking` fecha a conexão, `terminated` reabre) e os DOIS módulos (`armazenamento.ts` da sessão e o novo `armazenamentoDaFila.ts`) a usam. A interface `Armazenamento` da sessão **não muda**.

### Upgrade bloqueado por outra aba com a versão antiga aberta

- O código atual (v1) já tem `blocking: () => void fechar()`: a aba antiga **solta** a conexão quando uma aba nova pede a v2, então o upgrade em geral não trava.
- Depois de soltar, a aba antiga que tentar abrir o banco de novo com a versão 1 recebe `VersionError` (o banco já é v2). **Risco aceito e documentado:** uma aba com o código v1 que fique aberta durante a atualização perde o acesso ao banco (a próxima renovação de sessão falha e o aluno é levado ao login). A atualização do app só acontece por pedido do usuário e nunca durante uma prova (regra 5), então isso só acontece com uma aba esquecida em outra tela.
- Se mesmo assim o upgrade ficar **bloqueado** (`blocked()` do `openDB`: outra conexão não soltou), o app mostra "Feche as outras abas do Simulados ETEC para continuar" e espera até 5 s; passado isso cai para o modo em memória COM o aviso da seção 8 (a sessão continua em memória: o aluno pode ter de entrar de novo). Nunca se apaga o banco para "destravar".
- Teste: dois `openDB` sobre o mesmo `fake-indexeddb`, um v1 que NÃO solta (conexão que ignora `versionchange`) e um v2; confere o `blocked`, o aviso e o modo em memória.

---

## 3. UMA aba por prova

**Por quê:** duas abas com a mesma prova teriam duas filas, dois contadores de fim do tempo e, com a persistência, duas escritas no mesmo registro. A segunda aba não ajuda ninguém.

**Mecanismo (mesmo módulo de bloqueio da sessão):**

- Nome do lock: `prova:<contaId>:<tentativaId>` (inclui a conta: duas contas no mesmo navegador não disputam).
- Novo `criarPosseDaProva(gerenciador, nome)` ao lado de `bloqueio.ts`, reaproveitando `gerenciadorDoNavegador()`. Com `navigator.locks`: primeiro `request(nome, { ifAvailable: true }, ...)`; se o lock vem `null`, a aba é a **segunda** e entra numa fila `request(nome, { mode: 'exclusive' }, segurar)` que só resolve quando a primeira sai: **a segunda aba assume sozinha** quando a primeira fecha ou navega (o navegador libera o lock também se a aba morre). A aba dona segura o lock com uma promessa pendente até desmontar a tela.
- **SEM botão de "roubar" o bloqueio nesta fatia** (decisão já tomada).
- Estados: `verificando` -> `dona` | `outra`. A tela só carrega a fila e só faz o primeiro GET quando `dona`.

**O que a segunda aba mostra** (texto simples, sem enviar NADA, sem carregar a fila, sem contar tempo, sem tocar no IndexedDB além da leitura da sessão):

> **Esta prova já está aberta em outra aba ou janela.** Feche a outra para continuar aqui. Assim que ela fechar, esta aba assume sozinha. [Voltar para as provas]

Região `role="status"`; ao assumir, o foco vai para o título da prova (como ao trocar de questão) e um anúncio curto avisa "Esta aba assumiu a prova".

**Se `navigator.locks` não existir** (navegador antigo, jsdom): fallback com `BroadcastChannel` por tentativa e batimento (nome do canal separado do da sessão):

- A aba que quer a posse escuta 1,5 s; se ouvir um `{tipo:'dona', instancia}` fica `outra`; senão se declara `dona` e emite um batimento a cada 2 s.
- A segunda aba assume quando passam 6 s sem batimento (ou ouve `{tipo:'liberou'}` no `pagehide`/desmontar).
- Empate na abertura simultânea: vence o menor `instancia` (aleatório de 128 bits); a outra recua.
- **Limites (aceitos e documentados):** (a) aba dona em segundo plano pode ter timers estrangulados e perder o batimento, então a outra assume e passa a haver DUAS donas por um tempo: o dano é limitado porque o PUT de resposta é idempotente e o servidor guarda a última, mas a tela da dona esquecida pode mostrar uma escolha velha; (b) entre abas de navegadores/perfis diferentes não protege (nem o Web Locks protege); (c) sem BroadcastChannel nenhuma proteção entre abas (só dentro da aba). Por isso a segurança dura continua sendo o servidor (última escolha vence, PUT idempotente), e a regra "GET nunca sobrescreve escolha pendente" não muda.
- Testes: duas "abas" simuladas, cada uma com a sua instância do módulo e o mesmo gerenciador de locks falso (e, para o fallback, o mesmo canal falso), cobrindo: primeira dona, segunda fica `outra` sem enviar nada, primeira libera e a segunda assume, empate, contas diferentes não disputam, desmontar libera, StrictMode (montar, desmontar, montar) não vaza lock.

---

## 4. Retomar depois de recarregar (com rede)

```
recarregar (F5 / reabrir a aba)
        |
        v
 sessão restaurada (refresh em IndexedDB)  --- falha --> login (a fila PERMANECE; o mesmo aluno retoma ao entrar)
        |
        v
 posse da prova (Web Locks)  --- outra aba --> tela "já aberta em outra aba" (nada é lido nem enviado)
        |  dona
        v
 abrir o banco (v2)  --- falha/bloqueado --> memória + AVISO (seção 8)
        |
        v
 carregar do disco ANTES do primeiro GET:
    fila.pendente   -> vira "pendente" na fila em memória (escolha local = a persistida; sequência retomada)
    marcas          -> estado das marcas
    registros vencidos (validaAte) ou de outra conta -> apagados, não carregados
        |
        v
 GET /tentativas/{id}   (refetchOnMount: 'always', como hoje)
        |   status != EM_ANDAMENTO -> seção 6 (descartar, mostrar "não contadas")
        v
 restaurar(respostas[])  -> SÓ preenche questões SEM registro local (um "pendente" carregado conta como local:
                            o GET NUNCA o sobrescreve — regra da 4b, inalterada)
        |
        v
 o que estava pendente é reenviado (conta conferida, backoff e Retry-After de sempre)
        |
        v
 conferência D265 (ao abrir "Finalizar prova"): a tela = servidor (`salva`) + pendentes do disco;
 pendente nunca é diferença (inalterado)
```

- **Escrita antes do envio (write-ahead):** `registrar()` atualiza a memória na hora (a tela não espera) e agenda a gravação em lote (uma transação por tique); o PUT só sai depois que o registro foi gravado. Se a gravação falhar, o envio segue assim mesmo e a seção 8 avisa. Custo: alguns milissegundos entre escolher e o PUT; ganho: nenhuma escolha existe só na memória.
- **Confirmou:** `salva` na memória e compara-e-apaga no disco (seção 2).
- **Respostas "salvas" (confirmadas) e a D265:** depois de recarregar, "salvo" é exatamente o que o servidor devolveu em `respostas[]`; a conferência continua comparando a tela contra o servidor. Persistir as confirmadas não acrescenta informação e deixa dado velho no disco; recomendação: não persistir (pergunta 1).
- **O que muda na tela:** `TelaDaProva` espera `posse === dona` e `fila carregada` antes de habilitar o GET e de montar `Prova`; `Prova` passa a ler as marcas de um hook (hoje `useState` local). O resto (`Prova`, `ConfirmarFinalizacao`, `TelaFinal`) não muda.

---

## 5. Reenvio quando a rede volta

- Ouve `window` `online`/`offline`. **`navigator.onLine` é só uma dica** (pode dizer "online" sem internet, ou "offline" com rede): o envio continua dependendo do resultado real do PUT (`resultadoDoEnvio` já trata rede, 5xx, 429 e 503).
- `online`: UMA rodada imediata de `tentarAgora()` (todas as questões em `erro`/`pendente`), com intervalo mínimo de 1 s entre rodadas disparadas por `online`, para um navegador que dispara o evento em rajada não gerar laço. Depois disso vale o recuo de sempre (1, 2, 4, 8, 15 s; Retry-After com teto de 120 s).
- `offline`: não para nada (a dica pode estar errada); só deixa o aviso "Sem conexão: N respostas aguardam envio" (já existe, D257) aparecer mais cedo.
- **Uma só em voo por questão** (como hoje) e **conta conferida a cada envio** (`contaAtual() !== contaId` descarrega e não envia, D257) valem também para o que veio do disco.
- Reativar a aba (`visibilitychange`) também dispara uma rodada (o aparelho pode ter dormido).

---

## 6. Fim do tempo com fila persistida

- Quando a tentativa encerra (`fila.encerrar(motivo)`, por 409, GET, 0:00 ou botão), o que NÃO está confirmado vira `naoContada` **também no disco** (estado persistido), para sobreviver a um recarregamento entre o 200 do finalizar e a leitura da tela.
- A **tela final** (D263, D267) já lista as "não contadas" a partir da fila; isso não muda. Elas são **apagadas** (registros e marcas da tentativa): (a) ao sair da tela final ("Voltar para as provas" ou qualquer navegação), (b) por validade (`validaAte`) na limpeza de cada abertura do app, ou (c) quando a conta deixa de existir no navegador (seção 7).
- **Fila de uma tentativa que o servidor já encerrou** (reabrir pelo link, GET com status diferente de `EM_ANDAMENTO`): a fila é **descartada** (nada é reenviado: seria 409), e, se houver registros `pendente` do disco, a tela do aviso "Esta tentativa já terminou" mostra uma vez "N respostas não foram enviadas a tempo (questões ...)" e então apaga. As marcas somem junto.
- O reenvio do disco nunca tenta enviar para uma tentativa que o GET já mostrou encerrada, e o finalizar continua só por `finalizarTentativa`/`finalizarAgora`.

---

## 7. Troca de conta, logout e perda de sessão (privacidade e computadores compartilhados)

Hoje `aoEncerrar` (logout, perda, outra conta) chama `fila.descarregar()`, que esvazia a MEMÓRIA. Com a persistência, `descarregar` continua esvaziando só a memória e os timers; **apagar do disco passa a ser uma decisão explícita** de cada caso:

| Situação                                                                                                        | Memória                  | Disco                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Logout** (botão "Sair") com respostas não enviadas                                                            | esvazia                  | **PERGUNTA antes** ("Você tem N respostas ainda não enviadas. Se sair agora, elas serão perdidas.") com "Voltar" e "Sair e perder"; "Sair e perder" apaga a fila e as marcas DAQUELA conta e só então desloga |
| Logout sem nada pendente                                                                                        | esvazia                  | apaga marcas e registros vencidos da conta                                                                                                                                                                    |
| **Perda de sessão por expiração** (refresh recusado, regra dos ~20 s, 401)                                      | esvazia e para os envios | **NÃO apaga**: o mesmo aluno entra de novo e retoma                                                                                                                                                           |
| **Outra conta entra** (evento `entrou` com `contaId` diferente, ou `entrar()` com conta diferente das gravadas) | esvazia                  | ver a decisão abaixo                                                                                                                                                                                          |
| Evento `encerrada` de outra aba (logout lá)                                                                     | esvazia                  | a aba que fez o logout já decidiu (perguntou) e apagou                                                                                                                                                        |

**Nada da fila de uma conta é lido nem enviado por outra.** A chave começa por `contaId`; o carregamento só lê o prefixo da conta atual; o envio confere `contaAtual()` (já existe). Um registro cujo `contaId` não bate com a conta logada é tratado como lixo.

### O que fazer com a fila da conta ANTERIOR quando OUTRA conta entra

- **Opção A: apagar ao entrar a outra conta.** Privacidade máxima em laboratório compartilhado (nada do aluno A sobra no disco depois que o B entra); armazenamento sempre limpo. Risco: se a sessão do A expirou com respostas não enviadas e o B entra antes do A voltar, as respostas do A se perdem. Atenuante: o A só perde o que não chegou ao servidor, e (seção 8) tudo vence em `prazoEm` + margem de qualquer forma.
- **Opção B: manter até a validade.** O A volta e retoma. Risco: respostas e ids de tentativa de um possível menor ficam no disco de um computador compartilhado e podem ser lidas pelas ferramentas do navegador; cresce o armazenamento; e é mais um caso de teste (dois donos no mesmo banco). Também reforça a pergunta de LGPD (D24), ainda sem resposta.
- **Recomendação: A**, com o apagamento feito no momento em que o app confirma a nova conta (`entrar()` ou evento `entrou`) e **antes** de qualquer leitura da fila. É a opção que não deixa dado de menor para trás e a perda é limitada e rara. Ver pergunta 2.

---

## 8. Limites e falhas do IndexedDB

- **Uma entrada por questão por tentativa** (a chave garante) e **uma entrada de marcas por tentativa**.
- **Validade:** `validaAte = prazoEm + 10 min` (margem curta; o servidor só aceita até `prazoEm` + 3 s, D207). Limpeza na abertura do app e ao abrir cada prova: apaga o vencido, o de conta diferente da logada (seção 7) e o de tentativa já encerrada.
- **Falha do IndexedDB** (modo privado de alguns navegadores, cota cheia, `QuotaExceededError`, banco bloqueado, `SecurityError`): a fila **cai para a memória** (a implementação atual) e a tela mostra um aviso visível e fixo, em `role="status"`:

  > **As respostas não ficarão guardadas se você fechar esta página.**

  O envio online continua igual. A tela nunca bloqueia por causa disso. Uma falha isolada de GRAVAÇÃO (cota) também liga o aviso; uma falha de LEITURA no carregamento descarta o que não pôde ler e liga o aviso.

- **Testes:** armazenamento falso que lança em `openDB`, em `put` e com `QuotaExceededError`; confere o aviso, que o PUT sai mesmo assim e que nada quebra.

---

## 9. Plano de testes

**Unitários (`fake-indexeddb`, já é dependência):** armazenamento da fila (gravar, ler por prefixo, compara-e-apaga por `sequencia`, validade, registro estragado descartado, marcas separadas); upgrade v1 para v2; fila persistente (registrar grava antes de enviar; confirmar apaga; mudar a escolha no meio mantém o registro; encerrar marca `naoContada`; carregar do disco antes do GET; `restaurar` nunca sobrescreve o carregado); posse da prova (duas instâncias, locks falsos); fallback com canal falso; aviso de falha; limite de reenvio por `online`; logout com pergunta; troca de conta apaga.

**Duas "abas" simuladas:** duas instâncias de posse + fila sobre o MESMO banco falso e o MESMO gerenciador de locks falso.

**Recarregar simulado:** nova instância da fila sobre o mesmo banco depois de `descarregar` da primeira (sem apagar o disco).

**Propriedade (gerador próprio, semente fixa, SEM biblioteca nova; `mulberry32` como nos testes do relógio):** sequências aleatórias dos eventos `escolher(questão, letra|null)`, `rede cai`, `rede volta`, `recarregar`, `servidor 5xx`, `trocar de conta`, `encerrar`. Servidor simulado em memória que registra os PUT. Invariantes verificadas ao fim de cada sequência:

1. **A última escolha de cada questão vence:** o que o servidor guarda é a última escolha feita (com ordem de chegada embaralhada) ou a questão está pendente no disco.
2. **Nada sai com a conta errada:** nenhum PUT carrega a sessão de outra conta e nenhum registro de conta X é enviado quando a conta logada é Y.
3. **Nada é enviado duas vezes em paralelo** para a mesma questão.
4. **Nada fica na fila depois de encerrada:** depois de `encerrar` e da saída da tela final não há registro `pendente` daquela tentativa (e `naoContada` some na saída/validade).
5. **Marcas nunca criam resposta pendente.**
6. Recarregar nunca perde um pendente (todo pendente antes do recarregamento está no disco depois).
   Semente e cenário vão no diff se falhar (como no relógio). 2000 cenários.

### Doze sabotagens candidatas (cada uma com o teste que deve cair)

1. Enviar o PUT ANTES de gravar no disco (sem write-ahead) -> teste "grava antes de enviar" e a propriedade (6).
2. `restaurar` sobrescreve o pendente carregado do disco -> teste "GET nunca sobrescreve o carregado".
3. Apagar o registro na confirmação sem comparar a `sequencia` -> teste "mudar a escolha no meio mantém o registro" e propriedade (1).
4. Chave sem o `contaId` -> teste "outra conta não lê nem envia" e propriedade (2).
5. Carregar registros de outra conta -> o mesmo teste.
6. Marcar uma questão cria registro em `fila` -> teste "marca não cria pendente" e propriedade (5).
7. Upgrade apaga o store da sessão (ou recria) -> teste de upgrade v1 para v2.
8. Segunda aba envia (ignora a posse) -> teste das duas abas "a segunda não envia nada".
9. Segunda aba não assume quando a primeira libera -> teste "assume sozinha".
10. `online` dispara sem intervalo mínimo (laço) -> teste "uma rodada por `online`, mínimo de 1 s".
11. Logout apaga sem perguntar (ou perda de sessão apaga) -> testes do logout e da perda de sessão.
12. Falha do IndexedDB sem aviso (ou aviso sem cair para a memória) -> teste "falha do armazenamento".
    (Reserva, se alguma sobreviver: encerrar não marca `naoContada` no disco; validade ignorada; fila de tentativa encerrada é reenviada.)

---

## 10. Verificação na API real (sem navegador) e o que SÓ o navegador prova

**API real** (MySQL 8.4 descartável, jar do código atual, diretório vazio e sem perfil, segredos aleatórios só no ambiente, uma semente por banco, limpeza no fim, log sem token/senha/Bearer), com os módulos REAIS sobre `fake-indexeddb`:

- **R1:** com a rede "cortada" (fetch que falha), escolher respostas, "recarregar" (nova instância sobre o mesmo banco), religar e conferir que o servidor recebeu exatamente a última escolha de cada questão, uma vez.
- **R2:** duas "abas" (posse com `navigator.locks` do Node, se existir, senão o gerenciador falso): a segunda não envia.
- **R3:** prova curta de 1 minuto: pendentes no disco passam do prazo; o reenvio dá 409 EXPIRADA e eles viram `naoContada`; depois são apagados.
- **R4:** troca de conta: a fila da conta A nunca é enviada com o token da B e é apagada quando a B entra (opção A da seção 7).
- **R5:** reenvio de uma resposta já confirmada (idempotência do PUT) e coalescência (várias escolhas, uma entrada).
- **R6:** corpos: PUT só com `alternativa`, nenhum `tempoGastoMs`, nenhum campo de token/e-mail no que foi gravado no banco falso (varredura do conteúdo dos stores).

**Só o navegador real prova (fatia 8):** IndexedDB real e o upgrade com abas reais abertas; Web Locks e BroadcastChannel entre abas e janelas reais; comportamento da aba em segundo plano (timers estrangulados) e do aparelho dormindo; modo privado e cota reais; `online`/`offline` reais; `beforeunload` e recarregamento de verdade; bfcache.

---

## 11. Riscos, alternativas descartadas, decisões novas e docs

### Riscos

- **Duas donas no fallback sem Web Locks** (seção 3): mitigado por PUT idempotente e última escolha vence; documentado.
- **Aba antiga (v1) durante a atualização** (seção 2): risco aceito.
- **Dado de menores no disco de computador compartilhado** (seção 7): mitigado pela opção A, pela pergunta no logout e pela validade curta; continua dependendo da decisão de LGPD (D24).
- **Atraso do write-ahead:** milissegundos; medido nos testes.
- **Relógio de parede errado** afeta só a limpeza por validade (`validaAte`), nunca o prazo da prova (que é do servidor, D258).

### Alternativas descartadas

- **Persistir também as confirmadas:** dado velho e nenhuma informação a mais; o servidor é a fonte da verdade.
- **Salvar com `localStorage`:** proibido para dado de prova na prática (síncrono, sem transação, sem coalescência) e a regra 1 já o evita para token; IndexedDB é o padrão do projeto.
- **Fila fora de ordem por `autoIncrement`:** a chave por questão já dá a coalescência e a "última vence".
- **Roubar o bloqueio com um botão:** adiado (decisão tomada).
- **Sincronização em segundo plano (Background Sync):** depende de service worker (fatia 7).
- **Criptografar o disco:** a chave teria de morar no mesmo navegador; não protege e atrasa. Prefere-se guardar o mínimo e apagar cedo.
- **Um banco por conta:** troca o problema de limpeza por um de descoberta (listar bancos não é padronizado).

### Decisões de contrato novas (propostas; numeração a partir da D268)

- **D268** Esquema v2 do IndexedDB: `fila` e `marcas`, chave por conta/tentativa/questão, só pendentes, `naoContada` depois do encerramento, validação na leitura.
- **D269** Escrita antes do envio e compara-e-apaga por `sequencia`; coalescência por chave.
- **D270** Uma aba por prova: lock `prova:<conta>:<tentativa>`, segunda aba só informa e assume sozinha, sem "roubar"; fallback por canal e batimento com limites registrados.
- **D271** Retomada: carregar do disco antes do primeiro GET; pendente carregado conta como escolha local e o GET nunca o sobrescreve.
- **D272** Reenvio: `online` com uma rodada e intervalo mínimo, `offline` só informa, conta conferida a cada envio.
- **D273** Fim do tempo e encerrada: `naoContada` persistido, apagado ao sair da tela final ou por validade; fila de tentativa encerrada é descartada.
- **D274** Conta, logout e perda de sessão: logout com pendentes pergunta; perda de sessão não apaga; outra conta entra apaga a fila anterior (se a pergunta 2 for aceita).
- **D275** Falha do armazenamento: modo memória com aviso visível; validade `prazoEm` + 10 min; limpeza na abertura.
  Nenhuma mudança de API, de migration do servidor nem do `openapi.json`.

### O que muda na documentação

- `etec/docs/contrato-api-fase1.md`: D268 a D275, linha de histórico e "D1 a D275".
- `etec/docs/sprint4-respostas-aprovadas.md`: a fatia 5 usou D268 a D275; próxima numeração.
- `README.md` e `web/README.md`: a fila persistida, uma aba por prova e a retomada; a rota continua NÃO pronta para alunos reais.
- `memoria.md`: seção da fatia 5 (e das sub-fatias), com o critério para a fatia 8 (itens da seção 10).
- `CLAUDE.md` (seção 13): regra 19 (a fila só guarda ids públicos, letras e marcas; nunca token, e-mail, gabarito nem `tempoGastoMs`; a fila de uma conta nunca é lida nem enviada por outra).

### O que MUDA no código e o que NÃO muda

**NÃO muda:** a interface `FilaDeRespostas` (registrar, estadoDe, pendentes, restaurar, encerrar, travar, aguardarEnvios, adotarDoServidor, ouvir, obterVersao); `resultadoDoEnvio.ts` (único lugar que lê status/codigo); `envio.ts`; `fimDoTempo.ts`, `finalizar.ts`; `ConfirmarFinalizacao`, `TelaFinal`, `MapaDeQuestoes`; o relógio; o gerente da sessão e seu contrato (a conta continua vindo de `contaAtual()`).
**Muda:** `armazenamento.ts` (extrai `abrirBanco`, `VERSAO_DO_BANCO = 2`, upgrade); novo `armazenamentoDaFila.ts`; `filaEmMemoria.ts` ganha um gancho opcional de persistência (gravar, apagar-se-igual, marcar `naoContada`) e `carregar(entradas)`; novo `filaPersistente.ts` (fábrica que liga as duas coisas e cai para a memória em falha); `useFilaDeRespostas.ts` (carrega antes de liberar a tela, ouve `online`/`offline`/`visibilitychange`); novo `posseDaProva.ts` e `useUmaAbaPorProva.ts`; `TelaDaProva.tsx` (espera posse e carga, tela da segunda aba, aviso de falha); `Prova.tsx` (marcas por um hook persistido); `Painel.tsx`/`ContextoDeAutenticacao` (a pergunta do logout); `textos.ts`. A tela quase não muda.

---

## 12. Perguntas que precisam da sua decisão (com a minha recomendação)

1. **Persistir só as respostas PENDENTES ou também as confirmadas?** Recomendo **só as pendentes** (menos dado no disco, nenhum dado velho; o servidor devolve as confirmadas no GET).
2. **O que fazer com a fila da conta anterior quando OUTRA conta entra?** Recomendo **apagar ao entrar a outra conta** (opção A da seção 7), pela privacidade de menores em computador compartilhado.
3. **Logout com respostas não enviadas:** perguntar antes, em linha, com "Voltar" e "Sair e perder"? Recomendo **sim**. (A perda de sessão por expiração NÃO apaga, e o aluno que volta retoma.)
4. **Validade da fila:** `prazoEm` + 10 minutos? Recomendo **10 min** (o servidor só aceita até `prazoEm` + 3 s; a margem cobre relógio atrasado e recarregar na hora).
5. **Fallback sem Web Locks** (canal + batimento 2 s / 6 s, com os limites da seção 3): aceita, ou prefere **bloquear a prova** em navegador sem Web Locks? Recomendo **aceitar o fallback** (Web Locks existe nos navegadores atuais; o fallback é rede de segurança e o servidor segue protegendo os dados).
6. **Upgrade bloqueado:** esperar 5 s com a mensagem "Feche as outras abas" e cair para a memória com aviso? Recomendo **sim**, e nunca apagar o banco para destravar.
7. **Aviso quando o IndexedDB falha:** texto "As respostas não ficarão guardadas se você fechar esta página." fixo no topo da prova (não some até a falha passar)? Recomendo **sim**, em `role="status"`.
8. **Escrita antes do envio (write-ahead)**, aceitando alguns milissegundos entre escolher e o PUT? Recomendo **sim**.
9. **Marcas de revisão persistidas** em store separado, com a mesma validade? Recomendo **sim**.
10. **Reabrir tentativa encerrada com pendentes no disco:** mostrar uma vez "N respostas não foram enviadas a tempo (questões ...)" e então apagar? Recomendo **sim**.
11. **`online`/`offline`:** uma rodada imediata por `online` (intervalo mínimo de 1 s) e `offline` só informando? Recomendo **sim**.
12. **Ordem e paradas:** 5a (armazenamento, fila persistente, aviso, marcas; sem aba única ainda), 5b (uma aba por prova), 5c (retomar, rede volta, fim do tempo, logout e conta), cada uma com PR, relatório e PARADA? Recomendo **sim**; entre a 5a e a 5b a rota não vai a nenhum aluno real, então duas abas escrevendo no mesmo banco por um período não é problema.
