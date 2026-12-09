# Plano da fatia 6: resultado com gabarito e histórico

Estado: **6a PRONTA (PR #71, mesclado) e 6b PRONTA (PR da fatia 6b, branch `feat/web-historico`, aguardando revisão).** As perguntas da seção 10 foram respondidas (decisões da 6a e da 6b no CLAUDE.md, seção 13, regras 22 e 23, e no contrato, D277 a D282). Divergências da 6b em relação ao plano: a D279 já era a tela do resultado, então o histórico é a **D282** (a D280 e a D281 foram completadas); os parâmetros reais da lista são `page` e `size`; o link "Voltar para o histórico" aparece no resultado quando o aluno chegou pelo histórico; as sabotagens 9 a 12 do plano foram feitas na 6a e na 6b (ver os relatórios). A rota continua NÃO pronta para alunos reais (faltam 7, 8, texto alternativo das imagens e LGPD/menores). Texto original da proposta: escrito depois de ler: o contrato (`etec/docs/contrato-api-fase1.md`: linhas das rotas `GET /tentativas/{id}/resultado` e `GET /tentativas`, D75, D89, D206 a D210, D216 a D220, D22, D98, a seção "Formatação nos textos") e o esquema gerado (`web/src/api/schema.d.ts`: `ResultadoResponse`, `ItemDoResultadoResponse`, `TentativaResumoResponse`, `PaginaResponseTentativaResumoResponse`, `TentativaResponse`, as operações `tentativa_resultado` e `tentativa_listar`), e o código do front: `TelaDaProva.tsx`, `TelaFinal.tsx`, `resultadoDoEnvio.ts` (`resultadoDoFinalizar`), `ListaDeProvas.tsx` e `provas/api.ts` (paginação), `texto/conversor.ts` e `Texto.tsx`, `questao/paraTela.ts`, `testes/guarda.test.ts`, `useFilaDeRespostas.ts`, `ContextoDeAutenticacao.tsx` (o cache do React Query e o logout), `Layout.tsx` e `Painel.tsx`.

**Escopo:** a rota do resultado com gabarito e explicação (6a) e o histórico das tentativas com os links "Ver resultado" (6b). **Fora de escopo:** retificação e questão anulada (D22, pendência externa), PWA e CSP (fatia 7), navegador real e celulares (fatia 8), texto alternativo das imagens e LGPD/menores (D24). `tempoGastoMs` continua NÃO usado. **Backend:** não muda (a seção 2 mostra por que o histórico não precisa de campo novo). A rota continua NÃO pronta para alunos reais até a 7 e a 8.

---

## 0. Resumo das conclusões sobre a "direção já decidida"

| #   | Direção                                                                                                  | Veredito                                                                                                                                                                                                                                                                                                                                              |
| --- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Gabarito só depois de encerrada, rota `/tentativas/:id/resultado`, guarda liberada só para uma pasta     | **Confirmada**, com um acréscimo: a ROTA do front tem o mesmo texto `/resultado` da rota da API, então a guarda precisa de um segundo arquivo permitido (`src/rotas.ts`, só com construtores de URL do front). Seção 4.                                                                                                                               |
| 2   | Por questão: marcada, certa, explicação; filtro; texto e símbolo; sem `tempoGastoMs`                     | **Confirmada.** Proponho UMA questão por tela (a estrutura da prova) com mapa e filtro; a alternativa "página longa" está nas perguntas. Seção 3.                                                                                                                                                                                                     |
| 3   | Enunciado e alternativas do GET da tentativa; gabarito e explicação do GET /resultado                    | **Confirmada.** A junção é pelo `questaoId`; a explicação usa as MESMAS seis marcas (contrato, D98) e passa pelo MESMO conversor `Texto`. Seção 2 e 4.                                                                                                                                                                                                |
| 4   | Histórico: o resumo "deveria" trazer o total, mas o relatório da 5c diz que só traz os acertos           | **CONTESTADA, com a conferência feita:** o contrato (D217) e o esquema gerado TÊM `total` (`TentativaResumoResponse.total`, int32, "Número de questões da tentativa"). O que não tem `total` é o `GET /tentativas/{id}` (só `nota`), que é outra rota. Nenhuma mudança no backend. O roteiro da API real (R6) confirma com a API de verdade. Seção 2. |
| 5   | "Ver resultado" na tela final, no aviso "já terminou" e no histórico                                     | **Confirmada**, mais dois pontos: o alerta do fim por 409 na prova (que mantém a prova à mostra) e o link "Retomar/Ver resultado" por status. Histórico em `/historico`, com link no cabeçalho e no Painel. Seção 3.                                                                                                                                  |
| 6   | O resultado nunca depende da fila                                                                        | **Confirmada** e testável (a fila é apagada ao sair da tela final; a rota do resultado nem importa a fila).                                                                                                                                                                                                                                           |
| 7   | Cache: resultado e histórico entram no cache, limpos no logout e na troca de conta; `staleTime` moderado | **Confirmada**, com valores e uma proteção a mais (a conta entra na chave). Seção 5.                                                                                                                                                                                                                                                                  |

---

## 1. Estimativa (minutos de MÁQUINA, já contando +27%)

As três últimas fatias gastaram de 118 a 229 min e ficaram 22% a 27% acima do estimado. A conta abaixo é a estimativa-base multiplicada por 1,27, com sabotagens refeitas, rodadas de `verificar` e espera de CI dentro.

| Sub-fatia                                                                              | Código | Testes | Sabotagens (com ~2 refeitas) | API real | Docs | `verificar` 2x, PR, CI, relatório | Total                                    |
| -------------------------------------------------------------------------------------- | ------ | ------ | ---------------------------- | -------- | ---- | --------------------------------- | ---------------------------------------- |
| **6a** rota do resultado, guarda reescrita, view-model, links na tela final e no aviso | 36     | 52     | 26                           | 24       | 12   | 28                                | **~178**                                 |
| **6b** histórico (`/historico`), links por status, navegação                           | 22     | 32     | 14                           | 14       | 8    | 22                                | **~112**                                 |
| **Total**                                                                              |        |        |                              |          |      |                                   | **~290 min** (2 PRs, cada um com PARADA) |

Cada sub-fatia termina com **PARADA**: PR contra a `develop`, relatório e espera da sua revisão. A 6b só começa depois do merge da 6a. As 12 sabotagens candidatas da seção 6 se dividem em 8 (6a) e 4 (6b), mais as que a revisão pedir.

---

## 2. O que o contrato e o esquema dizem

### 2.1 `GET /tentativas/{id}/resultado` (D209, D210)

Só o STUDENT dono, só depois de a tentativa estar FINALIZADA ou EXPIRADA. A vencida em andamento é expirada (e a expiração gravada) antes de responder. A resposta traz `Cache-Control: no-store` e é a ÚNICA saída do aluno com gabarito e explicação (D75). Gabarito e explicação vêm da versão do SNAPSHOT (a questão como era no início da tentativa), nunca da versão publicada de hoje.

| `ResultadoResponse`            | Tipo                      | Observação                                                            |
| ------------------------------ | ------------------------- | --------------------------------------------------------------------- |
| `nota`                         | int32                     | na ETEC, o número de acertos                                          |
| `total`                        | int32                     | questões do snapshot (D89)                                            |
| `acertos`, `erros`, `emBranco` | int32                     | `acertos + erros + emBranco = total`; `erros` NÃO inclui as em branco |
| `itens[]`                      | `ItemDoResultadoResponse` | na ordem da prova                                                     |

| `ItemDoResultadoResponse` | Tipo           | Observação                                                                         |
| ------------------------- | -------------- | ---------------------------------------------------------------------------------- |
| `ordem`                   | int32          | posição da questão, de 1 a N                                                       |
| `questaoId`               | uuid           | o MESMO valor de `questoes[].questaoId` da tentativa (é a chave da junção)         |
| `alternativaMarcada`      | string ou null | letra A a E; null = em branco ou nunca respondida                                  |
| `gabarito`                | string         | a letra certa                                                                      |
| `correta`                 | boolean        | falso para a em branco                                                             |
| `explicacao`              | string ou null | do snapshot; nula quando não há; até 10.000 caracteres; as seis marcas do contrato |

### 2.2 `GET /tentativas/{id}` (o snapshot, já usado na prova)

`TentativaResponse` traz `questoes[]` (enunciado, textoApoio, grupoApoio, imagemUrl, alternativas[letra, texto], ordem, versao, `questaoId`), `respostas[]`, `status`, `nota` e `finalizadaEm`. De uma tentativa encerrada o GET devolve as mesmas `questoes` (verificado na API real na 4d: as chaves `questoes` e `respostas` estão lá). Não traz gabarito nem explicação (D75). **O que o resultado NÃO traz** (e vem daqui): enunciado, texto de apoio, imagem e as alternativas por extenso.

### 2.3 `GET /tentativas` (o histórico; D216 a D220)

Só o STUDENT (ADMIN e GUARDIAN dão 403). Paginação pelo envelope da seção 1 do contrato (`conteudo`, `pagina`, `tamanho`, `totalElementos`, `totalPaginas`; `size` padrão 20, máximo 50). Filtros `status` e `provaId`. Único `sort`: `iniciadaEm`, padrão `iniciadaEm,desc` (a mais recente primeiro; desempate pelo id interno). Antes de listar, expira só as vencidas do próprio aluno (D219): a tentativa que outro pedido está processando aparece como EM_ANDAMENTO (limitação D220).

| `TentativaResumoResponse` | Tipo                               | Em andamento                                        |
| ------------------------- | ---------------------------------- | --------------------------------------------------- |
| `id`                      | uuid                               |                                                     |
| `provaId`                 | uuid                               |                                                     |
| `tituloDaProva`           | string                             |                                                     |
| `status`                  | EM_ANDAMENTO, FINALIZADA, EXPIRADA |                                                     |
| `iniciadaEm`, `prazoEm`   | date-time                          |                                                     |
| `finalizadaEm`            | date-time ou null                  | **null**                                            |
| `acertos`                 | int32 ou null                      | **null** (o acerto só sai depois de encerrada, D75) |
| `nota`                    | int32 ou null                      | **null**                                            |
| `total`                   | int32                              | **sempre vem**: número de questões da tentativa     |

### 2.4 A conferência do `total` (direção 4)

- **Contrato:** D217 lista `total` no resumo ("total é o número de questões do snapshot, o mesmo nome do finalizar e do resultado").
- **Esquema gerado:** `TentativaResumoResponse.total: number` (obrigatório, int32). O `openapi.json` e o `schema.d.ts` batem (`api:check` passa).
- **O que causou a dúvida:** o `GET /tentativas/{id}` NÃO traz `total`, `acertos`, `erros` nem `emBranco` (só `nota`); foi isso que a 4d registrou (D266) e que o relatório da 5c repetiu de forma imprecisa. São rotas diferentes.
- **Conclusão:** o histórico mostra "Nota: X de Y questões" direto do resumo. **Não há tarefa de backend.** Se a API real (roteiro R6) contrariasse o esquema, o plano manda PARAR e perguntar, e a opção B vira "não mostrar o total, só a nota". Opções avaliadas se o total faltasse: **(A) campo aditivo no backend**, tarefa SEPARADA (migration não é necessária: `total` já é derivado; seria só o DTO e o `openapi.json`); **(B) não mostrar o total** (só "Nota: X"); **(C) derivar o total de outra rota** (GET da tentativa e contar as questões: um GET por item, N+1, descartada). Recomendação: (A) se faltasse, e (B) como saída imediata.

### 2.5 Códigos de erro e o que cada um vira na tela

| Rota      | Código                                  | Quando                                | Na tela                                                                                                                                                                                                                  |
| --------- | --------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| resultado | 400                                     | id malformado                         | NÃO acontece: o id que não é UUID vira "página não encontrada" antes de chamar a API (como `Tentativa.tsx`)                                                                                                              |
| resultado | 401                                     | sessão vencida                        | o gerente renova e repete (D242); se a sessão acabou, o app vai ao login                                                                                                                                                 |
| resultado | 403 `ACESSO_NEGADO`                     | papel diferente de STUDENT            | "Esta conta não pode ver resultados." e link para o início (só aluno usa o app, D248)                                                                                                                                    |
| resultado | 404 `TENTATIVA_NAO_ENCONTRADA`          | não existe ou é de outro aluno (D195) | "Não encontramos este resultado." e link para as provas                                                                                                                                                                  |
| resultado | **409 `TENTATIVA_EM_ANDAMENTO`**        | tentativa ainda em andamento (D210)   | "Esta prova ainda não terminou." com o link "Voltar para a prova". **Nada** da prova na tela; o app evita pedir o resultado antes (ver 3.3), então o 409 só aparece em corrida (a tentativa foi reaberta por outro lado) |
| resultado | 503 `RECURSO_OCUPADO` com `Retry-After` | banco ocupado (D176)                  | "O servidor está ocupado. Tente de novo." com o botão "Tentar de novo" (o `Retry-After` só orienta o texto: "daqui a N segundos"); nunca laço automático                                                                 |
| resultado | 429                                     | NÃO está no esquema desta rota        | tratado como o 503 por segurança, como no PUT (D254)                                                                                                                                                                     |
| resultado | rede, 5xx                               |                                       | "Não foi possível carregar o resultado." e "Tentar de novo"                                                                                                                                                              |
| histórico | 400                                     | parâmetros inválidos                  | NÃO acontece: o app só manda `page` e (opcional) `size` válidos                                                                                                                                                          |
| histórico | 401, 403, 503                           |                                       | como acima; 403: "Esta conta não tem histórico de provas."                                                                                                                                                               |

O mapeamento fica num único módulo PURO (`resultadoDaBusca`, a irmã de `resultadoDoEnvio`): é o único lugar que lê `status` e `codigo` destas duas rotas, para a tela só conhecer tipos de resultado (`carregado`, `naoEncontrado`, `emAndamento`, `semPermissao`, `ocupado`, `falhou`).

---

## 3. Desenho das telas e do fluxo

### 3.1 Rotas e navegação

- `/tentativas/:id/resultado` (rota protegida, só aluno): o resultado.
- `/historico` (rota protegida, só aluno): o histórico.
- **Como se chega ao histórico:** link "Histórico" no cabeçalho (`Layout`, dentro de `<nav aria-label="Principal">`, ao lado de "Provas") e um link "Ver o histórico" no Painel. O Layout só mostra a navegação para quem está logado e é aluno.
- **"Ver resultado" aparece em:** (1) a TELA FINAL (D263, D267), depois da nota e da contagem; (2) o aviso "Esta tentativa já terminou" (D266, hoje sem link) e o aviso "O tempo acabou..." quando a prova segue à mostra por 409 ou GET; (3) cada tentativa encerrada do histórico. Em andamento o histórico mostra "Retomar" (a mesma rota `/tentativas/:id`).
- Os links usam `rotas.ts` (seção 4): nenhuma tela escreve o caminho `/resultado` à mão.

### 3.2 A tela do resultado (UMA questão por tela, mobile-first)

```
h1  Resultado                       (+ "Prova enviada" ou "O tempo acabou", do status do GET, em texto)
    Nota: 3   Total de questões: 5   Acertos: 3 · Erros: 1 · Em branco: 1       (o que a API entrega, pt-BR)
h2  Revisão das questões
    [Filtro]  (•) Todas   ( ) Só as que errei ou deixei em branco          (grupo de rádio com legenda)
    nav "Mapa de questões": 1 ✓ certa · 2 ✗ errada · 3 ○ em branco ...     (botões com nome acessível completo)
h2  Questão 2 de 5                  (foco aqui ao trocar de questão, como na prova)
    [texto de apoio] [enunciado] [imagem, se houver]
    A) ...   B) ... ✗ Sua resposta (errada)   C) ... ✓ Resposta certa   D) ...   E) ...
    h3  Explicação                  (só se houver; senão "Esta questão não tem explicação.")
    [Anterior] [Próxima]                                  (percorrem só as questões do filtro)
    [Voltar para as provas] [Ver o histórico]
```

- **Estado da questão com TEXTO e SÍMBOLO, nunca só cor:** "✓ Você acertou", "✗ Você errou", "○ Você deixou em branco". Nas alternativas: "✓ Resposta certa" na letra do gabarito e "✗ Sua resposta (errada)" ou "✓ Sua resposta (certa)" na marcada. A cor (opcional) só reforça. O nome acessível do botão do mapa diz tudo ("Questão 2, errada").
- **Filtro:** "Todas" ou "Só as que errei ou deixei em branco" (errada OU em branco). Trocar o filtro leva à primeira questão do filtro, avisa o número ("Mostrando 2 de 5 questões.") em `role="status"` e mantém o mapa só com as do filtro. Se o filtro não deixa nenhuma (aluno gabaritou): "Você não errou nem deixou nada em branco." com o botão "Ver todas".
- **Lista de 30 a 50 questões:** uma por tela evita uma página com 50 imagens e 50 enunciados; o mapa permite pular (como na prova, `details`). Alternativa: página longa com âncoras (pergunta 1).
- **Foco e leitor de tela:** ao abrir, o foco vai para o `h1`; ao trocar de questão, para o `h2` da questão (`tabIndex=-1`); região `role="status"` para o aviso do filtro; nenhum `aria-live` por segundo. Sem atalhos de teclado próprios.
- **O que NÃO mostrar:** `tempoGastoMs`; nenhum campo fora da lista branca; nenhuma "dica" de nota por faixa; o gabarito de uma questão cuja junção falhou (mostra "Resultado desta questão indisponível").

### 3.3 O fluxo (diagrama)

```
 entrada: link "Ver resultado" (tela final | aviso "já terminou" | histórico)  ou URL direta
        |
        v
 id não é UUID? --sim--> "página não encontrada" (nenhuma chamada)
        |
        v
 GET /tentativas/{id}   (staleTime 0 / refetchOnMount "always": o status tem de ser o de agora)
   404 -> "Não encontramos..."            503/rede -> "Tentar de novo"
   status EM_ANDAMENTO -> tela "Esta prova ainda não terminou" + [Voltar para a prova]
                          (NENHUMA chamada a /resultado; nenhum gabarito)
        |  FINALIZADA ou EXPIRADA
        v
 GET /tentativas/{id}/resultado       (enabled só aqui)
   409 -> mesma tela de "ainda não terminou" | 404/403/503/rede -> tabela 2.5
        |  200
        v
 view-model por LISTA BRANCA  (paraResultado: valida números e letras A-E; junta pelo questaoId)
        |
        v
 tela: resumo + filtro + mapa + questão (enunciado e alternativas do GET; gabarito e explicação do resultado)
```

### 3.4 O histórico (`/historico`, 6b)

```
h1  Histórico
    (lista, mais recente primeiro)
    [Prova fictícia 2026]  Iniciada em 08/12/2026, 14:02
       FINALIZADA  Nota: 3 de 5 questões        [Ver resultado]
    [Prova curta]          Iniciada em 08/12/2026, 11:40
       EXPIRADA    Nota: 1 de 3 questões        [Ver resultado]
    [Simulado 3]           Iniciada em 07/12/2026, 09:10
       EM ANDAMENTO (prazo até 10:40)           [Retomar]
    [Carregar mais]        (só se houver próxima página; o botão some e o foco volta para o primeiro item novo)
```

- Cada item é um `<article>` com `h2` (título da prova), o status em TEXTO, a data e o link. **EM_ANDAMENTO:** não há nota (null por contrato): mostra "Em andamento" e o link "Retomar" para `/tentativas/:id` (ao abrir uma que na verdade expirou, a prova mostra "Esta tentativa já terminou" e, agora, o link para o resultado: o caso da limitação D220). **FINALIZADA e EXPIRADA:** "Nota: X de Y questões" e "Ver resultado". EXPIRADA diz "O tempo acabou" além do status.
- **Estado vazio:** "Você ainda não fez nenhuma prova." com o link "Ver as provas". **Erro:** "Não foi possível carregar o histórico." e "Tentar de novo". **Carregando:** "Carregando o histórico…" (`role="status"`).
- Sem filtros nesta fatia (pergunta 9). A data usa `Intl.DateTimeFormat('pt-BR')` sobre o instante UTC do servidor (só formata; não decide prazo).

---

## 4. A guarda reescrita e o view-model

### 4.1 Hoje

`guarda.test.ts` varre algumas pastas (`questao/`, `texto/`, `tentativa/`, `paginas/Tentativa.tsx`) procurando o caminho `/resultado` e os tipos `ResultadoResponse` e `ItemDoResultadoResponse` (D252, regra 13 do front). As outras pastas não são varridas, e o texto `/resultado` também é o da futura ROTA do front.

### 4.2 Depois: lista de pastas PERMITIDAS, não exceção solta

A guarda passa a varrer **todo** `web/src` e procurar o caminho da API e os tipos fora de uma lista fechada de permitidos:

| Permitido             | Por quê                                                                                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/resultado/**`    | a única pasta que chama `GET /tentativas/{id}/resultado` e importa `ResultadoResponse` e `ItemDoResultadoResponse`                                         |
| `src/rotas.ts`        | só os construtores das URLs do FRONT (`rotaDoResultado(id)`, `rotaDoHistorico()`); um teste garante que não tem `/api/`, `fetch`, `api.` nem import da API |
| `src/api/schema.d.ts` | gerado (já excluído hoje)                                                                                                                                  |
| `src/testes/**`       | os testes procuram e provam; o arquivo da guarda já é excluído                                                                                             |

Tudo o mais (inclusive `tentativa/`, `fila/`, `questao/`, `texto/`, `sessao/`, `provas/`, `paginas/`, `auth/`, `textos.ts`) continua PROIBIDO de conter `/resultado` e os tipos do resultado. A função da guarda vira PURA e testada com amostras (como a regex de hoje): `arquivosComResultadoForaDoPermitido(fontes, permitidas)`, com positivos e negativos (`./resultadoDoEnvio`, `resultadoFinal` e `resultadoDaBusca` NÃO contam; `'/api/v1/tentativas/{id}/resultado'` e `` `/tentativas/${id}/resultado` `` contam).

**Os testes que provam que o resto continua proibido:** (1) a amostra com um arquivo FALSO em `tentativa/`, em `fila/` e em `questao/` contendo a chamada da API: a função devolve esses arquivos; (2) o mesmo para os tipos; (3) um teste de "a guarda vê arquivos de verdade" (como hoje); (4) um teste de que `src/resultado/` existe e é o único com a chamada (se ninguém chamar, o teste avisa que a guarda está cega); (5) a regra de `console.*`, `eval`, `innerHTML` e a de textos soltos passam a varrer também `src/resultado/` (não é isenta).

### 4.3 O view-model por lista branca (`paraResultado`)

Montado como `paraTela` e `resultadoDoFinalizar`: copia SÓ os campos conhecidos e valida:

- `nota`, `total`, `acertos`, `erros`, `emBranco`: inteiros não negativos (como no finalizar); senão o resultado inteiro é "indisponível" (tela de erro com "Tentar de novo", nunca números inventados).
- Cada item: `ordem` (inteiro), `questaoId` (texto), `gabarito` (uma letra A a E), `alternativaMarcada` (A a E ou null), `correta` (boolean), `explicacao` (texto ou null). **Item incoerente** (letra fora de A a E, ou `correta` que contradiz as letras: marcada igual ao gabarito deve ser `true`; null deve ser `false`) vira "Resultado desta questão indisponível" (sem gabarito, sem estado); o resto continua.
- Qualquer outro campo (um servidor hostil que mande `gabaritoOficial`, `tempoGastoMs`, `html`, `script`) é IGNORADO.
- **Junção com o snapshot:** percorre as questões do GET da tentativa (na ordem de `ordem`) e acha o item pelo `questaoId` (Map); a posição NUNCA é a chave. Item sem questão correspondente é descartado; questão sem item mostra "Resultado desta questão indisponível". Se `itens.length` não bate com as questões, avisa em `role="status"` sem esconder o que existe.

### 4.4 A explicação e o servidor HOSTIL

- A explicação segue o mesmo formato das questões (contrato, seção "Formatação nos textos" e D98: só `<b>`, `<u>`, `<i>`, `<sup>`, `<sub>` e `<br>` exatos; só as entidades `&lt; &gt; &amp;`; até 10.000 caracteres): passa pelo MESMO `Texto` (conversor próprio). **Nenhum outro caminho** para HTML (guarda, regra 11 do front).
- Testes com servidor hostil: explicação com `<script>alert(1)</script>`, `<img src=x onerror=...>`, `<a href="javascript:...">`, `<b onclick="...">`, tags aninhadas além do limite, `&lt;b&gt;` (entidade vira o texto `<b>`), texto de 10.000 caracteres, explicação não string; itens com campos extras; `itens` que não é lista; `gabarito` de duas letras. Esperado: nada vira elemento fora das seis marcas, nenhum atributo, nenhum evento, nenhum campo extra no DOM (nem em `aria-*`), e a página não quebra.

---

## 5. Dados e cache

| Dado                                  | Chave                                                     | `staleTime`                                            | `gcTime`  | Observação                                                                                                                                     |
| ------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Tentativa encerrada (para o snapshot) | `['tentativa', id]` (a de hoje)                           | 0 na entrada do resultado (`refetchOnMount: 'always'`) | padrão    | o status tem de ser o de agora para nunca pedir o resultado antes da hora                                                                      |
| Resultado                             | `['resultado', contaId, id]`                              | **10 min**                                             | **2 min** | tentativa encerrada é estável (retificação e anulada são a D22, fora de escopo); o gabarito fica pouco tempo na memória depois de sair da tela |
| Histórico                             | `['historico', contaId]` (infinita, `pageParam` = página) | **30 s**                                               | padrão    | muda quando o aluno finaliza ou inicia outra; é invalidado ao finalizar e ao iniciar                                                           |

- **A conta na chave** (defesa em profundidade): se um dia o `clear()` do logout falhar, a conta nova NUNCA lê o resultado da anterior (a chave é outra). O resultado e o histórico NUNCA vão para IndexedDB, `localStorage` nem service worker: só memória do React Query.
- **Limpeza:** o `ProvedorDeAutenticacao` já faz `consultas.clear()` no logout, na perda de sessão e na troca de conta (`aoEncerrar`); a 6 acrescenta TESTES de que o resultado e o histórico somem do cache nesses três casos (e que a conta nova faz um GET novo).
- **Estados:** carregando (`role="status"`), erro com "Tentar de novo" (sem laço automático) e o aviso de `Retry-After` só como texto. A resposta do resultado tem `no-store`; o navegador não a guarda.
- **Invalidação:** `finalizar` (e o 0:00) já invalida `['tentativa', id]` (D263); a 6b acrescenta `['historico']`.

---

## 6. Plano de testes

**Unitários (vitest):** `paraResultado` (válidos, números inválidos, letra fora de A a E, `correta` incoerente, campos extras, `itens` fora do esperado, explicação não string); `resultadoDaBusca` (cada código da tabela 2.5); o filtro (função pura: todas, só erradas e em branco, ninguém); a junção por `questaoId` (itens embaralhados, item sem questão, questão sem item); `rotas.ts`; a guarda reescrita com amostras; formatação da data e do "Nota: X de Y".

**Tela inteira com msw (`onUnhandledFrame: 'error'`):** abrir o resultado de uma tentativa FINALIZADA e de uma EXPIRADA (resumo, mapa, estado de cada questão em texto e símbolo, alternativas marcadas, explicação); filtro (as três situações e a mensagem); navegação Anterior e Próxima só no filtro; foco no h1 e no título da questão; **tentativa em andamento: o GET /resultado NÃO é chamado** (o msw falha o teste se for) e a tela mostra "ainda não terminou"; 409 em corrida; 404, 403, 503 e rede; id inválido; servidor HOSTIL (4.4); o histórico (primeira página, "Carregar mais", total de páginas, vazio, erro, em andamento com "Retomar", encerrada com "Ver resultado", nota "X de Y"); os links "Ver resultado" na tela final e no aviso; cache limpo no logout, na perda de sessão e na troca de conta; a conta na chave.

**Acessibilidade básica por papéis e nomes:** `getByRole('heading', {level})` na ordem esperada (h1, h2, h3), nomes dos botões do mapa ("Questão 2, errada"), `radiogroup` do filtro com legenda, `status` do aviso do filtro, nenhum `role="img"` sem nome; `axe` NÃO entra (seria dependência nova: PARE e pergunte; a fatia 8 faz o teste real).

**Propriedade (gerador próprio `mulberry32`, semente 20261214, 1000 cenários, sem biblioteca nova):** resultados aleatórios (N de 1 a 50, letras aleatórias, `correta` coerente, itens embaralhados) contra o view-model e o filtro: (a) cada item aparece UMA vez e na posição certa pelo `questaoId`; (b) `acertos + erros + emBranco = total` é o que a tela mostra (nunca recalculado); (c) o filtro devolve exatamente as erradas e em branco; (d) o estado em texto de cada questão bate com as letras.

### As 12 sabotagens candidatas (cada uma com o teste que deve cair)

1. Uma chamada ao `/resultado` (ou o tipo) fora de `src/resultado/` (por exemplo, em `tentativa/`) -> a guarda reescrita (e a amostra com arquivo falso).
2. Estado só por cor (o texto e o símbolo removidos do item e do mapa) -> o teste de nomes e textos acessíveis do mapa e das alternativas.
3. Filtro errado (inverte, ou esquece as em branco) -> o teste do filtro (puro e na tela) e a propriedade (c).
4. O resultado é pedido antes de a tentativa encerrar (sem olhar o status do GET) -> "em andamento: nenhuma chamada a /resultado".
5. Cache não limpo no logout / chave sem a conta -> os testes de limpeza (logout, perda de sessão, troca de conta).
6. Explicação renderizada como HTML (`dangerouslySetInnerHTML` ou fora do `Texto`) -> a guarda de HTML e o teste de servidor hostil.
7. Junção por posição em vez de `questaoId` -> o teste de itens embaralhados e a propriedade (a).
8. Campos extras do servidor aparecem na tela (sem lista branca) -> o teste do servidor hostil.
9. O histórico mostra nota ou "Ver resultado" para a em andamento (e "Retomar" para a encerrada) -> os testes de link por status.
10. "Carregar mais" repete a página ou ignora `totalPaginas` -> o teste de paginação.
11. O 409 `TENTATIVA_EM_ANDAMENTO` tratado como erro genérico (sem a tela e o link) -> o teste do 409.
12. O total mostrado é calculado no cliente (`acertos + erros + emBranco`) em vez do `total` da API, ou `tempoGastoMs` lido -> o teste com valores que divergem de propósito e a guarda de `tempoGastoMs`.
    (Reserva, se alguma sobreviver: foco que não vai ao título; `Retry-After` virando laço; item incoerente mostrando gabarito.)

---

## 7. Verificação na API real (sem navegador) e o que só o navegador prova

Procedimento de sempre: MySQL 8.4 descartável em Docker, segredos aleatórios (inclusive `ADMIN_EMAIL` e `ADMIN_SENHA`) só em ambiente, jar do código atual (o `etec/` não muda), diretório vazio e sem perfil, uma semente por banco, limpeza no fim, log sem token, senha nem Bearer. Módulos REAIS (cliente, view-models, junção, filtro) em ambiente Node. O gabarito esperado vem do gabarito CONHECIDO da semente (`GABARITO_DA_SEMENTE`).

| #   | Roteiro                                                                                                                                                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Tentativa FINALIZADA (prova principal): responde algumas certas, uma errada, uma em branco; o resultado bate com o gabarito conhecido (acertos, erros, emBranco, nota, total) e com os itens; o view-model junta com o snapshot pelo `questaoId` (enunciado do GET, gabarito do resultado); a explicação (a semente não tem) chega nula |
| R2  | Tentativa EXPIRADA (prova curta de 1 minuto): o resultado depois do prazo; a em branco tem `alternativaMarcada` nula e `correta` falsa                                                                                                                                                                                                  |
| R3  | Antes de encerrar: **409 TENTATIVA_EM_ANDAMENTO** (sem detalhes e sem dado da prova); o fluxo do app (status primeiro) NÃO chega a chamar `/resultado`                                                                                                                                                                                  |
| R4  | Outro aluno: 404 `TENTATIVA_NAO_ENCONTRADA` (nunca 403 nem o resultado); papel ADMIN: 403                                                                                                                                                                                                                                               |
| R5  | Histórico com 3 tentativas do mesmo aluno (finalizar e iniciar de novo; uma EXPIRADA; uma em andamento): ordem mais recente primeiro; paginação com `size=2` (a 2ª página e o `totalPaginas`); nenhuma tentativa de outro aluno                                                                                                         |
| R6  | O `total` no resumo: presente em todas, inclusive na em andamento; `acertos` e `nota` nulos na em andamento (confirma a conferência da seção 2.4; se faltar, PARAR e perguntar)                                                                                                                                                         |
| R7  | Cabeçalhos e corpos: `Cache-Control: no-store` no resultado; nenhum `tempoGastoMs` enviado; o resultado e o histórico não carregam `tempoGastoMs`; a varredura de tudo que o app grava em IndexedDB (nada de gabarito nem explicação)                                                                                                   |

**Só o navegador real prova (fatia 8):** foco e leitor de tela de verdade; a navegação de 30 a 50 questões no celular de 360 px; imagens carregando e falhando de verdade; `no-store` e o botão Voltar do navegador (o resultado não reaparece do cache do navegador depois do logout); impressão; o desempenho de trocar de questão com imagens.

---

## 8. Riscos, alternativas descartadas, decisões novas e documentação

### Riscos

- **A rota do front e a guarda:** o caminho `/resultado` é o mesmo da API e da rota do front; por isso o `rotas.ts` permitido e testado.
- **Gabarito em memória:** o React Query guarda o resultado até o `gcTime` (2 min) e até o logout; mitigado pela chave com a conta, pelo `clear()` e por NUNCA persistir.
- **Corrida do status:** o histórico pode mostrar EM_ANDAMENTO para uma tentativa que expirou (D220); o "Retomar" leva a uma tela que já mostra o aviso e o link do resultado.
- **Tentativa com muitas imagens no resultado:** uma questão por tela e o pré-carregamento limitado (3 em paralelo, como na prova).
- **Retificação e questão anulada (D22):** se um dia mudar o gabarito, o resultado do snapshot continua o do início da tentativa (contrato D209); a tela não promete nada além disso.

### Alternativas descartadas

- **Resultado dentro da tela da prova ou da tela final:** quebraria a regra de que o gabarito nunca chega à tela da prova (D252).
- **Pré-buscar o resultado ao finalizar:** colocaria o gabarito no cache sem o aluno pedir, antes da hora de sair da tela final.
- **Persistir o resultado offline (IndexedDB):** gabarito no disco de computador compartilhado; descartado (regra 19 do front).
- **Página longa com as 50 questões:** possível (pergunta 1); descartada como padrão pelo peso e pelo leitor de tela.
- **Calcular o total no cliente (ou derivar de N GETs):** o contrato já traz o `total`.
- **`axe-core` nos testes:** dependência nova (PARE e pergunte); fica para a fatia 8 no navegador.

### Decisões de contrato novas (propostas, a partir da D277)

- **D277** Rota do resultado e guarda: `/tentativas/:id/resultado`; o resultado só é pedido depois de o GET da tentativa mostrar FINALIZADA ou EXPIRADA; a chamada e os tipos ficam SÓ em `src/resultado/`; `src/rotas.ts` é o único outro arquivo com o caminho; a guarda varre todo o `web/src`.
- **D278** View-model e junção do resultado: lista branca, validação, item incoerente "indisponível", junção pelo `questaoId`, a explicação pelo mesmo conversor das seis marcas, o estado em texto e símbolo, o filtro "Todas" e "Só as que errei ou deixei em branco".
- **D279** O histórico: `/historico`, "Carregar mais", item por status (Retomar, Ver resultado), "Nota: X de Y questões" com o `total` do resumo (D217), estado vazio.
- **D280** Os links "Ver resultado" (tela final, avisos de encerrada, histórico) e a navegação (cabeçalho e Painel).
- **D281** Cache do resultado e do histórico: chaves com a conta, `staleTime` 10 min e 30 s, `gcTime` 2 min, limpeza no logout, na perda de sessão e na troca de conta, nada persistido.
  Nenhuma mudança de API, de migration nem de `openapi.json`.

### O que muda na documentação

- `etec/docs/contrato-api-fase1.md`: D277 a D281, linha de histórico, "D1 a D281"; `sprint4-respostas-aprovadas.md`: a fatia 6 e a próxima numeração.
- `README.md` e `web/README.md`: o resultado e o histórico; a rota continua NÃO pronta para alunos reais (7, 8, imagens, LGPD).
- `memoria.md`: seções da 6a e da 6b, e o critério para a fatia 8 (seção 7).
- `CLAUDE.md` (seção 13): a regra 13 é REESCRITA (o gabarito só existe em `src/resultado/`; a tela da prova, a fila e as demais pastas nunca chamam `/resultado`) e uma regra nova (próximo número livre) sobre o cache do resultado (com a conta, limpo no logout, nunca persistido). Edição pontual.

### O que MUDA no código e o que NÃO muda

**NÃO muda:** a tela da prova e a fila (continuam sem `/resultado`), `FilaDeRespostas`, `resultadoDoEnvio`, `resultadoDoFinalizar` (a tela final continua com a lista branca do finalizar), o relógio, `fimDoTempo`, `finalizar`.
**Muda/entra:** `src/resultado/` (api, `paraResultado`, `resultadoDaBusca`, filtro, tela, mapa), `src/historico/` (api, lista, tela), `src/rotas.ts`, `App.tsx` (duas rotas), `Layout.tsx` e `Painel.tsx` (links), `TelaFinal.tsx` (o link "Ver resultado"), `TelaDaProva.tsx` e `Prova.tsx` (o link nos avisos de encerrada), `provas/api.ts` (invalidação), `textos.ts`, `guarda.test.ts` (reescrita), e as funções de api no `src/resultado/`.

---

## 9. Divisão em sub-fatias

- **6a (PARADA):** `rotas.ts`, a guarda reescrita, `src/resultado/` (api, `paraResultado`, `resultadoDaBusca`, junção, filtro, tela), a rota `/tentativas/:id/resultado`, os links "Ver resultado" na tela final e nos avisos. Testes, propriedade, 8 sabotagens, R1 a R4 e R7.
- **6b (PARADA):** `src/historico/`, a rota `/historico`, os links de navegação, o "Ver resultado" e o "Retomar" por status, a invalidação. Testes, 4 sabotagens, R5 e R6.

---

## 10. Perguntas que precisam da sua decisão (com a minha recomendação)

1. **Uma questão por tela (como a prova) ou página longa com âncoras?** Recomendo **uma por tela**, com o mapa e o filtro (peso, leitor de tela, imagens).
2. **Mostrar a imagem da questão no resultado?** Recomendo **sim** (com o mesmo `ImagemDaQuestao`, até 3 em paralelo); o bloqueio do texto alternativo (D251) continua valendo.
3. **Rota do histórico `/historico` e links no cabeçalho e no Painel?** Recomendo **sim**.
4. **"Ver resultado" também nos alertas de encerrada da prova (409 e GET) e no "Esta tentativa já terminou"?** Recomendo **sim**.
5. **A conta na chave do cache (`['resultado', contaId, id]`)?** Recomendo **sim** (defesa em profundidade, custo zero).
6. **Valores de cache:** resultado `staleTime` 10 min e `gcTime` 2 min; histórico `staleTime` 30 s. Aprova? Recomendo **sim**.
7. **Item incoerente (`correta` que contradiz as letras, letra fora de A a E):** mostrar "Resultado desta questão indisponível" sem gabarito, em vez de falhar a tela inteira? Recomendo **sim**.
8. **Tamanho da página do histórico:** o padrão da API (20). Recomendo **20**, como a lista de provas.
9. **Filtros no histórico (por status ou por prova)?** Recomendo **não nesta fatia** (a API já suporta; entram depois se pedirem).
10. **A conferência do `total` (seção 2.4) basta, ou quer que a 6b só comece depois de eu confirmar o `total` na API real (R6)?** Recomendo que o R6 rode no começo da 6b e que eu PARE e pergunte se o `total` faltar (tarefa de backend separada).
11. **Dividir em 6a (resultado e guarda) e 6b (histórico e navegação), cada uma com PR, relatório e PARADA?** Recomendo **sim**.
12. **Nota "Total de questões" na tela do resultado: mostrar o `total` do resultado ou o do histórico quando vier de lá?** Recomendo o do **próprio resultado** (uma fonte por tela) e a conferência de que os dois batem no roteiro real.
