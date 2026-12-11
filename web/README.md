# web/ — front do Simulados ETEC

PWA em React + TypeScript (Vite). Estado: esqueleto (fatia 1), **autenticação** (fatia 2: cadastro, login, logout, restauração da sessão e rota protegida) e **lista de provas e iniciar tentativa** (fatia 3). A tela da prova vem na fatia 4: hoje `/tentativas/:id` é só um marcador.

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
- **Troca de conta (D245):** o registro da sessão guarda o id público da conta (o `id` de `GET /me`); dentro do bloqueio, se o registro é de OUTRA conta, a aba perde a sessão sem enviar nem apagar o refresh do outro aluno, e o evento `entrou` do canal (só o id, nunca token) faz o mesmo nas outras abas.
- Detalhes e decisões: D239 a D245 em `etec/docs/contrato-api-fase1.md`.

## Provas (fatia 3)

- A página inicial do STUDENT lista `GET /provas` por "Carregar mais" (React Query, `staleTime` de 60 s, chave sem token); o botão Iniciar chama `POST /tentativas` (D246 e D247). O papel vem de `GET /me`: quem não é STUDENT vê só o aviso e o Sair, sem chamar `/provas` (D248).
- `src/provas/api.ts` tem as chamadas tipadas; `src/provas/ListaDeProvas.tsx` a lista; `src/paginas/Tentativa.tsx` o marcador de `/tentativas/:id`.

## Verificação contra a API real

Sem navegador, com o mesmo cliente e os mesmos módulos de sessão (IndexedDB de teste em memória). Precisa de uma API de pé (por exemplo, o jar com um MySQL descartável e segredos só por ambiente, nunca o `application-local.yml`):

```
VITE_API_BASE_URL=http://localhost:8099 npm run api:real
```

Cria um usuário FICTÍCIO aleatório a cada execução e não imprime token. Os passos das fatias 3, 4b e 4c (a 4c espera ~65 s por causa da prova curta da semente, 1 minuto) (lista, início, 409, troca de conta) precisam da semente de `e2e/seed.ts`, criada pela própria API com o administrador do banco descartável: suba a API com `ADMIN_EMAIL` e `ADMIN_SENHA` (valores aleatórios só no ambiente, nunca no repositório) e passe as mesmas duas variáveis a `npm run api:real`. A semente é 100% FICTÍCIA (nunca conteúdo real de prova: o repositório é público) e também roda sozinha: `node e2e/seed.ts`. O que só um navegador prova (CORS, Web Locks e BroadcastChannel entre abas, IndexedDB real) fica para a fatia 8 (Playwright).

## Texto e componentes de questão (fatia 4a)

- `src/texto/conversor.ts`: varredura de uma passada, só os 11 tokens exatos, o resto é texto literal; `src/texto/Texto.tsx`: mapa fechado de seis componentes. Texto de questão só passa por aqui (D250).
- `src/questao/`: `paraTela.ts` (view-model por lista branca), `Enunciado`, `TextoDeApoio`, `Alternativas` (rádios nativos, só leitura nesta fatia), `ImagemDaQuestao` e `useImagensDaProva` (no máximo 3 pré-carregamentos, não bloqueia a questão; D251). O gabarito nunca chega a estes componentes (D252).
- Os testes de imagem trocam a `Image` por uma classe controlável (o jsdom não carrega imagens).

## Tela da prova (fatia 4b)

- `/tentativas/:id` (`src/tentativa/TelaDaProva.tsx`, `Prova.tsx`, `MapaDeQuestoes.tsx`): abre com a tentativa do cache e sempre reconsulta o GET para restaurar as respostas do servidor; uma questão por tela, mapa em divulgação nativa, foco no título ao trocar (D253, D256).
- **Responder só pela camada de envio** (D254): `FilaDeRespostas` (interface), `filaEmMemoria.ts` (implementação, com reenvio 1/2/4/8/15 s e Retry-After), `resultadoDoEnvio.ts` (o único lugar que lê status e codigo) e `envio.ts` (o PUT, só com a alternativa). A fatia 5 troca a fila por IndexedDB sem mexer na tela.
- **Relógio e fim do tempo (fatia 4c):** `src/relogio/` (o modelo do relógio, o formato `m:ss`, os anúncios e o armazenamento do tempo restante), `src/tentativa/fimDoTempo.ts` (a sequência do 0:00, que NUNCA finaliza no escuro: confere com o servidor antes) e `finalizar.ts` (o finalizar com recuo, que a 4d reaproveita no botão). Constantes nomeadas: 5000 ms (limite para ressincronizar), 2000 ms (o GET do 0:00) e 3000 ms (a espera dos envios). D258 a D261.
- **Finalizar a prova (fatia 4d):** `ConfirmarFinalizacao.tsx` (a confirmação em linha com as contagens e a conferência com o servidor), `conferencia.ts` (a comparação pura), `TelaFinal.tsx` (a tela final, só com a lista branca do finalizar) e `fimDoTempo.finalizarAgora` (a MESMA máquina do 0:00, single-flight). O limite B do relógio usa o `tempoRestanteSegundos` quando falta o `Date`. D262 a D266.
- **Fila persistida (fatia 5a):** `src/fila/` (`armazenamentoDaFila.ts`, `persistenciaDaFila.ts`, `filaPersistente.ts`) liga a fila em memória ao IndexedDB (banco v2: objetos `fila` e `marcas`), com escrita antes do envio (limite de 1 s), compara-e-apaga pela sequência, retomada antes do primeiro GET e queda para a memória com aviso. D268, D269, D271 e D275 em parte. Falta o resto (5c).
- **Uma aba por prova (fatia 5b):** `src/sessao/posseDaProva.ts` (a posse por Web Locks, lock `prova:<contaId>:<tentativaId>`, fila de pedidos cancelável) e `src/tentativa/usePosseDaProva.ts`; a casca de `TelaDaProva` pede o lock antes de ler o disco. A segunda aba só informa e assume sozinha. O lock é solto ao desmontar, trocar de conta, sair, perder a sessão e na tela final. **Sem Web Locks não há proteção** (sem aviso para o aluno; a segurança dura é o servidor). D270.
- **Fila offline COMPLETA (fatia 5c):** `src/fila/sairDaConta.ts` (a decisão do logout com pergunta), `src/fila/lotesEmAberto.ts` (o registro dos lotes em memória que o logout manda gravar), `src/tentativa/useAoSairDeVerdade.ts` (só age na saída de verdade, nunca na montagem: o StrictMode) e os novos métodos do `armazenamentoDaFila` (contar pendentes da conta, apagar a conta, apagar as outras contas, limpar na abertura, `naoContada`). Reenvio por `online` e `visibilitychange` (intervalo mínimo de 1 s), `naoContada` no disco, aviso das não enviadas, logout que pergunta e outra conta que entra apaga a fila anterior. D272 a D275.
- **Resultado com gabarito (fatia 6a):** `src/resultado/` é a ÚNICA pasta que chama o GET do resultado e conhece os tipos dele (`api.ts`, `paraResultado.ts` com a lista branca, a junção pelo `questaoId` e o filtro, `resultadoDaBusca.ts` com o mapa de erros, `TelaDoResultado.tsx`, `Revisao.tsx`); `src/rotas.ts` monta os caminhos das telas (nenhuma tela escreve `/resultado` à mão). A guarda (`src/testes/guarda.test.ts`) varre todo o `web/src` contra uma lista fechada de permitidos. Cache do resultado: chave com a conta, 10 min fresco, 2 min na memória, só memória, limpo no logout (D277 a D281). A verificação real está em `scripts/verificar-api-real-resultado.ts`.
- **Histórico (fatia 6b):** `src/historico/` (`api.ts` é o único chamador da lista `GET /tentativas`; `paraHistorico.ts` com a lista branca, o dedupe das páginas, a nota e a ação por status; `resultadoDoHistorico.ts` com o mapa de erros; `TelaDoHistorico.tsx` com "Carregar mais"; `ItemDaLista.tsx`; `formato.ts` com a data). Rota `/historico` (só aluno), links "Histórico" no cabeçalho e "Ver meu histórico" no Painel e no resultado (`rotas.ts`). Cache `['historico', contaId]`, 30 s, só memória, limpo no logout, e invalidado ao iniciar e ao finalizar (D282). O histórico nunca chama `/resultado` e nenhum código lê ou envia `tempoGastoMs` (guarda). A verificação real está em `scripts/verificar-api-real-historico.ts`.
- **PWA, CSP e cabeçalhos (fatia 7a):** `public/manifest.webmanifest` e os ícones (PROVISÓRIOS: `pwa/icones.ts` os desenha em Node puro e `npm run icones:gerar` os regrava; a arte definitiva é do responsável pelo produto); `seguranca/` (`origens.ts` valida `VITE_IMAGENS_ORIGENS` e `VITE_API_BASE_URL`, `politicaCsp.ts` é a ÚNICA função da CSP, `cabecalhos.ts` monta os cabeçalhos, o `Cache-Control` por caminho e gera o `_headers` e o trecho do nginx, `plugin.ts` aplica tudo no `vite preview` e grava os arquivos em `dist/`); `seguranca/gerados/` são os modelos versionados (`npm run seguranca:gerar`); `pwa/conferirDist.ts` e `npm run dist:conferir` conferem o `dist/` e rodam no fim do `verificar`. Para ver os cabeçalhos: `npm run build && npm run preview` e `curl -I http://localhost:4173/`. No `npm run dev` a CSP NÃO é aplicada (o Vite injeta script inline do hot reload). O ícone provisório é um ✓ (o "S" da 7a lembrava um "5").
- **Ambiente de teste local (fatia 8a):** `npm run ver-o-app` sobe MySQL descartável (Docker), a API (jar de `etec/target/`), a semente fictícia (prova pequena de 5, curta de 1 minuto e GRANDE de 50 questões geradas por código), um aluno de teste e o app (`vite preview`), e imprime só a URL e o e-mail e a senha do aluno fictício; `npm run ver-o-app -- --tentativas=45` cria tentativas finalizadas para o histórico; `npm run ver-o-app:parar` desliga e limpa (contêiner, volume, processos e portas). Código em `ferramentas/` (a lógica testável, com Docker e processos injetados) e `scripts/ver-o-app.ts`; os segredos só na memória e por variável de ambiente (CLAUDE.md, regra 28). Guia: `COMO-VER-O-APP.md`; roteiro de navegador (a 8b executa): `docs/roteiro-fatia8.md`. O CI audita as dependências de produção (`npm audit --omit=dev`, nível moderate); os 4 avisos de `glob`/`minimatch` vêm do `workbox-build` (devDependency, só no build): rever quando sair versão corrigida. D289.
- **Service worker, atualização e aviso offline (fatia 7b):** `pwa/configuracaoDoSw.ts` (a configuração do `generateSW`, lida pelo `vite.config.ts` e pelos testes: precache SÓ do shell, `/api` negada, sem `runtimeCaching`, `skipWaiting` e `clientsClaim` falsos); `src/pwa/` (`instancia.ts` registra por `workbox-window`, só em produção e só se o navegador suporta; `servicoDeAtualizacao.ts`; `emProva.ts` a decisão pura; `travas.ts` lê o Web Locks; `AvisoDeAtualizacao.tsx` e `AvisoSemConexao.tsx` no `Layout`). O aviso nunca aparece na rota da tentativa, com fila pendente nem com trava `prova:*` de outra aba, avaliado ao mostrar e no clique. `dist:conferir` confere o `sw.js` (precache = shell, uma rota só, sem estratégia de cache, `skipWaiting` só na mensagem). Dependências novas (versões exatas): `vite-plugin-pwa` 2.0.0, `workbox-build` 7.4.1 (dev) e `workbox-window` 7.4.1; o `npm audit` mostra 4 avisos moderados em `glob` e `minimatch`, que vêm do `workbox-build` (só roda no build; `npm audit --omit=dev` dá 0). Para ver o service worker: `npm run build && npm run preview` (nunca no `npm run dev`). D286 a D288. **Pendências de produção:** os hosts das imagens (`VITE_IMAGENS_ORIGENS`), se a API fica na mesma origem do front (`VITE_API_BASE_URL`), qual host serve o front e o HTTPS/HSTS (Módulo 17) e a arte definitiva dos ícones. D283 a D285.
- **Acabamento e acessibilidade (fatia 9a, D290):** `src/estilos/tokens.css` (únicas cores literais do app, mais espaçamentos, fontes do sistema, `--alvo-minimo` de 44 px e `--altura-barra`) e `src/estilos/base.css` (estilo base global: links, botões, campos, foco de 3 px, sem animação nova); `estilos/contraste.ts` e `testes/contraste.test.ts` (razão WCAG e tabela de pares, 4,5:1 para texto e 3:1 para foco e bordas); `testes/css-guarda.test.ts` (cor literal, `outline: none`, alvo de 44 px, estilo inline); `foco/useFocoNoTitulo.ts` (o foco vai ao `h1` ao abrir a tela, no `Layout`); "Pular para o conteúdo" sem `#conteudo` na URL. Sem mudança de lógica nem dependência nova.
- **Identidade visual "gabarita" (D291):** paleta roxa e âmbar em `src/estilos/tokens.css`; `src/estilos/placar.module.css` (telas de nota); `src/paginas/Capa.tsx` (topo das telas de entrada); `src/paginas/CartaoContinuar.tsx` e `useProvaEmAndamento.ts` (cartão "Continuar da questão N", só leitura). Os ajustes de celular ficam nos `@media (max-width: 40rem)` de cada módulo CSS.
- A rota está completa para uso online em uma aba, a fila offline está completa, o resultado com gabarito e o histórico existem, e o manifesto e a CSP também, mas **continua não pronta para alunos reais**: falta executar à mão os itens offline (12, 13 e 15), de atualização (21 e 22), de 360 px e zoom (25 e 26) e os aparelhos (o roteiro foi rodado no Chrome do computador na 8b), o texto alternativo das imagens, a decisão de LGPD/menores, o banco de questões, o deploy e a identidade visual definitiva.

## Tipos da API

`src/api/schema.d.ts` é GERADO do instantâneo do backend: não edite à mão. Mudou a API? O backend atualiza o instantâneo no mesmo PR e aqui se roda `npm run api:gen`.
