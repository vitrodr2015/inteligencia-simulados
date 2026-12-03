# web/ — front do Simulados ETEC

PWA em React + TypeScript (Vite). Esta pasta é só o **esqueleto** (Sprint 4, fatia 1): não há login nem telas de prova ainda.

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

## Configuração

`VITE_API_BASE_URL` (veja `.env.example`) é **público**: vai para o bundle. Vazio = mesma origem (proxy do Vite em desenvolvimento). Nunca coloque segredo em variável `VITE_*`.

## Tipos da API

`src/api/schema.d.ts` é GERADO do instantâneo do backend: não edite à mão. Mudou a API? O backend atualiza o instantâneo no mesmo PR e aqui se roda `npm run api:gen`.
