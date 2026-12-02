# Coleções do Postman

Uma coleção por recurso, atualizada **a cada endpoint novo** (parte do "pronto" de cada tarefa).

| Coleção | Recurso |
|---|---|
| `auth.postman_collection.json` | Autenticação e autorização (`/api/v1/auth/*`, `/api/v1/me`, `/api/v1/termos/vigente`): cadastro com todos os 400, signin e as falhas com o mesmo 401, refresh, `GET /me`, token ruim, o negar por padrão e o que o STUDENT não pode (D113, D121, D122), o firewall (D124) e o CORS (D123; rode a API com `CORS_ALLOWED_ORIGINS=https://app.exemplo.invalid`). |
| `materia.postman_collection.json` | Matéria (`/api/v1/materias`): POST, GET (por id e listagem paginada, com ordenação e filtros), PUT, PATCH disable/enable, DELETE e os erros 400, 404, 405, 409 e 415; textos curtos (espaços das pontas, descrição em branco, emoji e pontos de código), sort único (D101) e o 409 do DELETE de matéria com subtópicos |
| `subtopico.postman_collection.json` | Subtópico (`/api/v1/subtopicos`): POST, GET (por id e listagem paginada, com filtros `materiaId`, `nome` e `ativo`), PUT (com `CAMPO_IMUTAVEL`), PATCH disable/enable (idempotência), DELETE, matéria desativada (`MATERIA_INATIVA`, D109), nome duplicado (caixa, acento e espaços), pontos de código e os erros 400, 404, 405, 409 e 415 |
| `prova.postman_collection.json` | Prova (`POST` e `PUT /api/v1/admin/provas`, `GET /api/v1/provas` e `GET /api/v1/provas/{id}`; escrita só ADMIN, leitura também do STUDENT, D149 a D151, D170 e D189 a D191; a pasta "Aluno" cria matéria, subtópico e uma prova de uma questão, publica e lê como STUDENT: só publicadas, DTO próprio, 404 no rascunho e 400 com `status`): apagar a prova em rascunho (`DELETE /api/v1/admin/provas/{id}`, D185); editar (substituição total, quantidade, 409 `PROVA_DUPLICADA`); as recusas de `PATCH /api/v1/provas/{id}/publish`; criar (completa, só com o obrigatório, banca em branco, limites, mass assignment), todos os 400 de validação e de corpo ilegível (inclusive `"ano":"2024"` e decimal), 415, o 409 `PROVA_DUPLICADA` (caixa, acento e espaços; combinações parciais repetidas convivem), listagem (filtros `ano`, `semestre`, `status`, ordenação com os anos nulos, paginação), busca por id (404 `PROVA_NAO_ENCONTRADA`, 400) e a autorização (401, 403 do STUDENT nas escritas e das rotas que ainda não existem) |
| `questao.postman_collection.json` | Questão (`POST /api/v1/admin/provas/{id}/questoes`, `GET /api/v1/admin/questoes/{id}`, `GET /api/v1/admin/questoes`, `PUT /api/v1/admin/questoes/{id}` e `PUT /api/v1/admin/provas/{id}/gabarito`, só ADMIN): PUT do rascunho (`CAMPO_IMUTAVEL`, `SUBTOPICO_INATIVO`), gabarito em lote e o 409 `PROVA_COM_QUESTOES_ACIMA_DA_QUANTIDADE`; publicar a prova (`PATCH /api/v1/provas/{id}/publish`) e as escritas recusadas depois; abrir versão nova e publicar a questão (`POST /api/v1/admin/questoes/{id}/versoes` e `PATCH /api/v1/admin/questoes/{id}/publish`, D181 a D183); apagar a questão e descartar o rascunho (`DELETE /api/v1/admin/questoes/{id}`, D184); cria a própria matéria, os subtópicos e a prova; cadastro (completo, mínimo, idempotente com 200, 409 `QUESTAO_NUMERO_EM_CONFLITO`), todos os 400 (inclusive marcação, `<br/>`, host da imagem e UUID curto), 404, 409 `SUBTOPICO_INATIVO`, 415; leitura por id e `?versao=n`; listagem (filtros, paginação, filtro inexistente com lista vazia e os 400, inclusive `sort=numero,desc` e `status=ARQUIVADA`); o contador `questoesCadastradas`, o 409 `SUBTOPICO_COM_QUESTOES` e a autorização. `PROVA_NAO_EDITAVEL` aparece na pasta de publicar a prova |
| `tentativa.postman_collection.json` | Tentativa (`POST /api/v1/tentativas`, `GET /api/v1/tentativas/{id}` e `PUT /api/v1/tentativas/{id}/respostas/{questaoId}`, `POST /api/v1/tentativas/{id}/finalizar`, `GET /api/v1/tentativas/{id}/resultado` e `GET /api/v1/tentativas` (histórico), só STUDENT, D192 a D220; a pasta "Responder" salva, reenvia, deixa em branco e cobre os 400, 404, 401 e 403 do PUT, sem o 409, que depende do tempo): cria a própria matéria, o subtópico e uma prova de uma questão e a publica; iniciar (201 com `Location`, 409 com `tentativaId`, os 400), ler (200 sem gabarito nem explicação, 404, 400) e 401 e 403. A pasta "Finalizar e resultado" provoca o 409 do resultado antes de finalizar, finaliza (e repete), mostra a revisão e cobre 404, 400, 403 e 401. A pasta "Histórico" lista as tentativas do próprio aluno (resumo sem gabarito, filtros por status e por prova, tamanho máximo, ordem) e cobre os 400, 403 e 401. A expiração pelo tempo, inclusive o finalizar depois do prazo (200 com EXPIRADA) e a expiração antes de listar, não está na coleção |
| `importacao.postman_collection.json` | Importação em lote (`POST /api/v1/admin/importacoes`, só ADMIN): cria a própria matéria, os subtópicos e a prova; lote novo, reimportação (tudo ignorado), gabarito divergente, subtópico inativo ignorado, 409 com todos os conflitos, 409 `SUBTOPICO_INATIVO` com índice e numero, os 400 (inclusive `questoes[i].campo`, repetidos, prova inexistente, UUID curto), 413 (corpo gerado por script), 415 e a autorização. A recusa da importação numa prova publicada (`PROVA_NAO_EDITAVEL`) não está nesta coleção; a rota de publicar existe (D178) e o caso está coberto pelos testes de integração |

## Como usar
1. No Postman: `Import` → escolha o arquivo `.postman_collection.json`.
2. A variável `baseUrl` já vem como `http://localhost:8080`; ajuste se a aplicação estiver em outra porta.
3. Rode **na ordem** (Collection Runner ou uma a uma). Os `POST` guardam os ids nas variáveis da coleção (`materiaId` etc.) por script de teste, e cada coleção apaga o que criou no fim, para poder rodar de novo. Rode uma coleção por vez, com o banco sem matérias de mesmo nome (a do Subtópico cria Biologia, Inglês, Artes e Filosofia; a da Matéria cria Matemática, Física, Química, História, Geografia e outras).
4. Para subir a aplicação no banco local: `SPRING_PROFILES_ACTIVE=local` (veja o `README.md` da raiz, seção "Banco local").

## Rodar pelo newman (linha de comando)
As coleções leem `baseUrl`, `adminEmail` e `adminSenha` com `pm.collectionVariables`, então um arquivo de ambiente do newman **não** os alimenta. Faça uma **cópia** da coleção, em uma pasta fora do repositório, com esses três valores preenchidos (a senha e o e-mail do ADMIN que você gerou para a subida), rode `npx newman run <copia>` e **apague a cópia** no fim. Nunca grave esses valores no arquivo do repositório. O relatório de uma rodada completa está em `etec/docs/verificacao-real-sprint3.md`. O limite de tentativas (5 falhas de signin por e-mail em 15 minutos) vale: uma pasta nova deve usar um usuário novo, e, se rodar a coleção `auth` de novo na mesma origem, espere o `Retry-After` se vier 429.

## Convenções
- Nome do arquivo: `<recurso>.postman_collection.json`.
- Requisições agrupadas em pastas por verbo, com a pasta "Limpeza" no fim.
- Toda requisição tem um teste de status (`pm.test`), então o Runner mostra o que passou.
- Sem segredos nas coleções. O token vai numa variável (`{{accessToken}}`), nunca no arquivo; e-mail e senha de teste são gerados por script a cada rodada.
- As coleções da Matéria e do Subtópico usam **duas identidades**: o **ADMIN** faz tudo (é o `Authorization` da coleção, `{{adminToken}}`) e um **STUDENT** descartável faz a pasta "Como STUDENT" (`{{studentToken}}`). O STUDENT se cadastra sozinho por script (`postman.*@exemplo.invalid`); o ADMIN NÃO se cadastra por API: ele nasce na subida da aplicação (bootstrap do Módulo 12), então você informa `adminEmail` e `adminSenha` (variáveis da coleção, **vazias no arquivo**) com os valores usados no bootstrap (passo abaixo). Sem elas, a coleção para com uma mensagem dizendo o que fazer. Os usuários descartáveis ficam no banco local, porque ainda não há `DELETE /me`.
- As coleções saem de chamadas reais à aplicação; o relatório com as respostas de cada rodada fica em `etec/docs/`.

## Preparar o ADMIN (passo a passo, uma vez, no Windows)
O ADMIN não se cadastra pela API: ele nasce na **subida da aplicação**, pelo bootstrap (`ADMIN_EMAIL` e `ADMIN_SENHA`, D45 e D126). Quem digita a senha é você, no PowerShell, sem eco e sem arquivo. A senha do banco **não aparece e não é pedida**.

1. Na pasta `etec/`, no **PowerShell**, defina as duas variáveis **na janela em que vai subir a API** (a senha tem de 12 a 72 caracteres):

```powershell
$email = Read-Host "E-mail do administrador"
$seguro = Read-Host "Senha do administrador (12 a 72 caracteres)" -AsSecureString
$env:ADMIN_EMAIL = $email
$env:ADMIN_SENHA = [System.Net.NetworkCredential]::new("", $seguro).Password
```

2. Suba o banco e a API (veja o `README.md` da raiz). No log deve aparecer `Administrador inicial criado.`. Se já existia um admin, a subida o ignora e as variáveis não têm efeito (e **não trocam a senha**); nesse caso use a senha que você já tem, ou veja "Esqueci a senha do admin" no `README.md`.
3. **Depois da primeira subida, tire a senha do ambiente:** `Remove-Item Env:ADMIN_SENHA, Env:ADMIN_EMAIL`.
4. No Postman, abra a coleção **Matéria** (e depois a do **Subtópico**), clique no nome dela, aba **Variables**, e preencha na coluna **Current value** (não na *Initial value*, que é a que vai para o arquivo): `adminEmail` com o e-mail do passo 1 e `adminSenha` com a senha que você digitou. Clique em **Save**. **Nunca grave esses valores no arquivo da coleção nem no Git.**
5. Rode a coleção. O papel é lido do banco a cada requisição. Se aparecer "Defina as variáveis adminEmail e adminSenha", o passo 4 não foi salvo.

Alternativa **só em desenvolvimento**: cadastrar um usuário pela API e promovê-lo por SQL (`UPDATE usuario SET papel = 'ADMIN' WHERE email = '...'`, ver o `README.md`).
