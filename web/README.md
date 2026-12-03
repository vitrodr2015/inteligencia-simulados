# web/ — front do Simulados ETEC

PWA em React + TypeScript (Vite). Estado: esqueleto (fatia 1) e **autenticação** (fatia 2: cadastro, login, logout, restauração da sessão e rota protegida). Ainda não há telas de prova.

Regras do front: seção 13 do `CLAUDE.md` da raiz.

## Requisitos

- Node 26 (LTS ativa, versão em `.nvmrc`) e npm. O `.npmrc` usa `engine-strict` e `save-exact`.

## Comandos (rode dentro de `web/`)

| Comando                               | O que faz                                                           |
| ------------------------------------- | ------------------------------------------------------------------- |
| `npm ci`                              | instala exatamente o que está no `package-lock.json`                |
| `npm run dev`                         | sobe o Vite; `/api` vai por proxy para `http://localhost:8080`      |
| `npm run build` / `npm run preview`   | gera `dist/` (não versionado) / serve o build                       |
| `npm test`                            | vitest (jsdom, testing-library, msw)                                |
| `npm run lint` / `formatar` / `tipos` | eslint / prettier (só confere) / `tsc --noEmit`                     |
| `npm run api:gen`                     | regenera `src/api/schema.d.ts` de `../etec/docs/openapi.json`       |
| `npm run api:check`                   | falha se o `schema.d.ts` estiver defasado em relação ao instantâneo |
| `npm run verificar`                   | tudo acima, em sequência; é exatamente o que o CI roda              |
| `npm run api:real`                    | verifica contra a API REAL (ver abaixo); NÃO roda no CI             |

## Configuração

`VITE_API_BASE_URL` (veja `.env.example`) é **público**: vai para o bundle. Vazio = mesma origem (proxy do Vite em desenvolvimento). Nunca coloque segredo em variável `VITE_*`.

## Sessão (autenticação)

- O **access token** vive só na memória (`src/sessao/gerente.ts`); o **refresh** só em IndexedDB (`src/sessao/armazenamento.ts`, banco `simulados-etec`, objeto `sessao`). Nunca no armazenamento simples do navegador nem em cookie.
- Um refresh por vez entre as abas (`src/sessao/bloqueio.ts`: `navigator.locks`; sem ele, exclusão mútua só dentro da aba), relendo o refresh do IndexedDB; várias renovações na mesma aba dividem uma requisição.
- Regra dos ~20 s: um refresh enviado sem resposta conhecida há mais de 20 s NÃO é reapresentado; a sessão termina e o app vai ao login.
- 401 `NAO_AUTENTICADO`: um refresh e uma repetição da chamada; segunda 401 = sessão perdida. Logout e perda avisam as outras abas por BroadcastChannel (só o tipo do evento).
- Detalhes e decisões: D239 a D244 em `etec/docs/contrato-api-fase1.md`.

## Verificação contra a API real

Sem navegador, com o mesmo cliente e os mesmos módulos de sessão (IndexedDB de teste em memória). Precisa de uma API de pé (por exemplo, o jar com um MySQL descartável e segredos só por ambiente, nunca o `application-local.yml`):

```
VITE_API_BASE_URL=http://localhost:8099 npm run api:real
```

Cria um usuário FICTÍCIO aleatório a cada execução e não imprime token. O que só um navegador prova (CORS, Web Locks e BroadcastChannel entre abas, IndexedDB real) fica para a fatia 8 (Playwright).

## Tipos da API

`src/api/schema.d.ts` é GERADO do instantâneo do backend: não edite à mão. Mudou a API? O backend atualiza o instantâneo no mesmo PR e aqui se roda `npm run api:gen`.
