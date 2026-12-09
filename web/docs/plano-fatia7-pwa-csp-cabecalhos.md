# Plano da fatia 7: PWA, CSP e cabeçalhos

Estado: **7a PRONTA (PR #75, mesclado) e 7b PRONTA (PR da fatia 7b, branch `feat/web-pwa-sw`, aguardando revisão).** Divergências da 7b em relação ao plano: (1) a 7b usou D286 a D288 (a D286 do plano, "o CSP e os cabeçalhos", já tinha sido a D284 na 7a); (2) sem aviso "pronto para uso offline" (sem `clientsClaim` a aba atual só é controlada na próxima abertura, e o aviso seria enganoso); (3) o `sw.js` e a configuração citam \`/api\` só na lista de negados da navegação (a regra "não citam /api" do plano virou "só na lista de negados"); (4) a contagem de pendentes do gerente conta só \`pendente\` (não \`naoContada\`) e uma leitura que falha conta como pendente; (5) as dúvidas 2, 6, 10 e 12 foram respondidas no prompt da 7b (fumaça com o plugin 2.0.0 passou no Vite 8.4.1; \`prompt\` sem \`skipWaiting\` automático; aviso offline incluído; 7a e 7b separadas). Estado anterior: 7a PRONTA (PR da fatia 7a, branch \`feat/web-pwa-csp\`); 7b NÃO começou. As dúvidas 1, 3, 4, 5, 7, 8, 9, 11 e 13 da seção 10 foram respondidas pelo responsável no prompt da 7a (1, 5, 8, 9, 11 e 13 como recomendado; 3 e 4 por variável de build; 7 com ícones geométricos próprios, nunca a identidade da ETEC ou do Centro Paula Souza); as dúvidas 2, 6, 10 e 12 são da 7b e seguem abertas (a 6 já tem a Q10 como base). Divergências da 7a em relação ao plano: (1) a fonte única fica em `web/seguranca/` e `web/pwa/` (fora de `src/`, para o Node ler sem o app); (2) a varredura do `dist/` por `/resultado` e `localhost` só vale fora do JS do app, porque o bundle tem as rotas do app e o `new URL('http://localhost')` do roteador; (3) o `Cache-Control` do `_headers` não repete o `/*` com `no-cache` (hosts que juntam valores duplicados quebrariam o cabeçalho): só os caminhos explícitos, e o padrão do host deve revalidar; (4) a lista da `Permissions-Policy` ficou sem `interest-cohort` (obsoleto) e não foi revalidada na documentação; (5) a D286 é a próxima decisão livre (a 7a usou D283 a D285, e não D283 a D286 como o plano previa). Texto original da proposta: escrito depois de ler: `CLAUDE.md` (seção 13, regras 1 a 23, em especial a 5), `memoria.md`, `web/README.md`, `web/vite.config.ts`, `web/index.html`, `web/package.json`, o contrato (`etec/docs/contrato-api-fase1.md`: CORS D100, D123, D180, D221; cabeçalhos D127 e D222; imagens D36, D46, D251), `etec/docs/sprint4-respostas-aprovadas.md` (Q10, Q11, Q15, Q16, Q20) e o código de `web/src/` (`sessao/`, `fila/`, `tentativa/`, `auth/`). As afirmações sobre manifest, service worker, CSP e `vite-plugin-pwa` vêm das fontes da seção 12; o que NÃO consegui confirmar está marcado como **(não confirmado)**.

**Backend (`etec/`): não muda.** Tudo o que depende de mudança nele é dúvida (seção 10), não ação.

---

## 0. Decisões que o responsável JÁ tomou e que este plano só aplica

| #    | Decisão aprovada (Sprint 4)                                                                                                                                                           | Onde se aplica      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Q10  | Atualização do service worker **por pedido (`prompt`)**, nunca durante a prova, **sem `skipWaiting` automático**.                                                                     | 7b, seção 5         |
| Q11  | **Não cachear imagens das questões** (pré-carregar ao abrir a prova).                                                                                                                 | 7b, seção 4         |
| Q16  | A Sprint entrega **CSP e cabeçalhos como arquivo de configuração neutro, testado no `vite preview`**; o host (Módulo 17) só os aplica.                                                | 7a, seções 6 e 7    |
| Q20  | Dependências aprovadas na Sprint, entre elas `workbox-window` **via `vite-plugin-pwa`**. (A regra do prompt desta fatia pede que a instalação continue sendo dúvida: ver a dúvida 1.) | seção 4             |
| Q4   | "A defesa real é CSP estrita, renderização segura das questões e as proteções da API."                                                                                                | seção 6             |
| D251 | "A defesa em profundidade é a CSP `img-src` da fatia 7": o cliente não repete a lista de hosts de imagem.                                                                             | seção 6 (`img-src`) |

Regras do `CLAUDE.md` que esta fatia não pode quebrar: **5** (o service worker NUNCA guarda respostas de `/api`, só o shell; a atualização só por pedido do usuário e NUNCA durante uma prova; sem `skipWaiting` automático), **1** (token só em memória e IndexedDB), **19 a 23** (fila, resultado e histórico nunca em disco do navegador fora do que já existe, nem em service worker).

---

## 1. Resumo e escopo

**7a (manifesto, ícones, CSP e cabeçalhos de segurança):** `manifest.webmanifest`, ícones, um arquivo único e neutro com a política CSP e os cabeçalhos (a fonte da verdade), aplicado no `vite dev`/`vite preview` e exportado para o host em `dist/`; testes por string, por JSON e por leitura do `index.html`; conferência do `dist/` depois do build. **Não há service worker na 7a.**

**7b (service worker do shell, atualização e tela offline):** `vite-plugin-pwa` (ver dúvida 1) com precache só do shell, o aviso "Nova versão disponível" com a regra de nunca aparecer na prova, e um aviso simples de "sem conexão". A 7b é a que mexe com ciclo de vida e é a de maior risco.

**NÃO entra** (continua pendente, com dono):

- navegador real e celulares (instalar de verdade, offline real, atualização real, Lighthouse, leitor de tela): **fatia 8**;
- texto alternativo das imagens: **backend** (bloqueio do beta, D251 e Q21);
- LGPD e dados de menores (D24);
- deploy com HTTPS e **HSTS de produção**, proxy confiável e escolha do host: **Módulo 17**;
- notificações push e sincronização em segundo plano (`background sync`): não são necessários (a fila persistida da fatia 5 já reenvia).

A rota continua **NÃO pronta para alunos reais** depois da 7. Faltam a fatia 8, o texto alternativo das imagens e a decisão de LGPD.

---

## 2. Estado de hoje

| Item                          | Hoje                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifesto                     | **Não existe.** Não há `web/public/`, `manifest`, favicon nem ícones.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Service worker                | **Não existe.** Nenhuma referência a `serviceWorker` em `web/src/` (conferido com `git grep`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `index.html`                  | Mínimo: `lang="pt-BR"`, `meta viewport`, `title`, `<div id="raiz">` e **um único** `<script type="module" src="/src/main.tsx">`. **Nenhum script nem estilo inline**, nenhum `onclick`. Sem `theme-color`, sem `link rel="manifest"`.                                                                                                                                                                                                                                                                                                                                                       |
| Estilos                       | CSS Modules (arquivos `.css`), sem `<style>` inline no código e **sem `style={...}` em `src/`** (conferido com `git grep`). Sem `url(...)`, `@import` nem `@font-face` nos CSS: **nenhuma fonte externa**.                                                                                                                                                                                                                                                                                                                                                                                  |
| CSP e cabeçalhos              | **Nenhum.** O front não envia cabeçalho algum; quem os enviaria é o servidor que servir o `dist/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Quem serve o front            | **Hoje:** só o servidor de desenvolvimento do Vite (`npm run dev`, porta 5173, com `proxy` de `/api` para `http://localhost:8080`) e o `vite preview`. **Em produção: indefinido** (o `CLAUDE.md` seção 12 diz "CD: ainda não definido"; o README manda rodar só em `localhost` até o Módulo 17). **O Spring NÃO serve o front**: `spring.web.resources.add-mappings: false` (memoria.md).                                                                                                                                                                                                  |
| Origens a que o front fala    | (1) **A API**: `VITE_API_BASE_URL` (valor público, **vazio = mesma origem**, com o proxy do Vite no desenvolvimento). O backend aceita CORS por `app.cors.allowed-origins` (vazio = sem CORS; em produção só `https`), então o front pode ficar em **outra origem**. (2) **Imagens das questões**: `https`, host permitido por `app.imagens.hosts-permitidos` (`IMAGENS_HOSTS_PERMITIDOS`; padrão `localhost`; D36, D46), **definido por ambiente e ainda sem valor de produção** (item 1 do checklist do Módulo 17). Nenhuma outra origem (sem CDN de fontes, sem analytics, sem iframes). |
| Cabeçalhos que a API já envia | `Cache-Control` com `no-store` em **toda** resposta (D222); `X-Content-Type-Options: nosniff` e `X-Frame-Options: DENY` nas respostas da cadeia de segurança (D127); `Access-Control-Expose-Headers: Location, Retry-After, Date` (D180, D221). Estes são da **API**: não protegem o HTML do front.                                                                                                                                                                                                                                                                                         |
| Build                         | `vite build` (Vite 8.4.1, Node 26) gera `dist/` com `index.html`, um JS e um CSS com hash (406 kB / 5,96 kB na 6b), sem divisão em pedaços (`import()` dinâmico não é usado).                                                                                                                                                                                                                                                                                                                                                                                                               |

**O que falta para decidir** (viram dúvidas): onde o front vai ser servido (dúvida 5), de que origem vêm as imagens (dúvida 3) e se a API fica na mesma origem do front (dúvida 4).

---

## 3. Manifesto

### 3.1 Conteúdo proposto (`web/public/manifest.webmanifest`, ou gerado pelo plugin com a mesma lista)

| Membro             | Valor proposto                                                                                        | Motivo                                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `name`             | `Simulados ETEC`                                                                                      | É o `textos.app.nome` de hoje.                                                                                                   |
| `short_name`       | `Simulados`                                                                                           | Nome sob o ícone (cabe em 12 caracteres). **Dúvida 7.**                                                                          |
| `description`      | `Simulados online para quem vai fazer a prova da ETEC.`                                               | É o `textos.app.rodape`.                                                                                                         |
| `id`               | `/`                                                                                                   | Identidade estável do app, independente de `start_url`.                                                                          |
| `start_url`        | `/`                                                                                                   | Abre o Painel (ou o login, se não houver sessão). **Sem `?source=pwa`** nesta fatia (não há analytics).                          |
| `scope`            | `/`                                                                                                   | O app inteiro, inclusive `/tentativas/:id` e `/historico`.                                                                       |
| `display`          | `standalone`                                                                                          | Pedido da fatia. É um dos valores que a instalação aceita (`standalone`, `fullscreen`, `minimal-ui`, `window-controls-overlay`). |
| `orientation`      | **omitido**                                                                                           | Não travar a orientação: o aluno usa o aparelho como quiser.                                                                     |
| `lang` e `dir`     | `pt-BR` e `ltr`                                                                                       | Como o `index.html`.                                                                                                             |
| `theme_color`      | `#0b1f3a`                                                                                             | O azul-marinho que o cabeçalho já usa (`Layout.module.css`). **Dúvida 7.**                                                       |
| `background_color` | `#ffffff`                                                                                             | O fundo da página hoje.                                                                                                          |
| `categories`       | `["education"]`                                                                                       | Só informativo.                                                                                                                  |
| `icons`            | PNG `192x192` e `512x512` com `purpose: "any"`, mais um `512x512` com `purpose: "maskable"` (ver 3.2) | O mínimo para a instalação no Chrome são os de 192 e 512 px. O maskable precisa de pelo menos 512 px.                            |
| `shortcuts`        | **omitido**                                                                                           | Nada de atalhos nesta fatia (cada um seria outra superfície a testar).                                                           |

No `index.html`, além do `<link rel="manifest">` (que o plugin injeta), entram `<meta name="theme-color" content="#0b1f3a">` e `<link rel="icon">`, `<link rel="apple-touch-icon">` (180 x 180). Tudo isso são tags **sem script**, compatíveis com a CSP.

### 3.2 Como gerar os ícones SEM dependência nova

Opções (dúvida 7):

- **A (recomendada para esta fatia): ícones provisórios gerados por um script nosso**, `web/scripts/gerar-icones.mjs`, em Node puro (`node:zlib` e escrita manual do PNG, sem `sharp` nem `canvas`): fundo `#0b1f3a` e um símbolo geométrico simples (por exemplo, um "check" branco ou um círculo) calculado por pixel. Gera `icone-192.png`, `icone-512.png`, `icone-512-maskable.png` (símbolo dentro da **zona segura**, o círculo central de 80% do lado), `apple-touch-icon.png` (180) e um `favicon.svg` escrito à mão. Os PNG são commitados em `web/public/` (arquivos binários; `.gitattributes` ganha `*.png binary`). O script fica no repositório para regerar. Custo: o desenho é feio e **provisório**; a identidade visual é de quem o produto pertence.
- **B: a pessoa entrega a arte final** (um PNG quadrado de pelo menos 512 x 512 e, se houver, uma versão para maskable com margem). Os PNG finais entram em `web/public/` e o script só os redimensiona se um dia precisar. É a melhor para o beta, mas depende de você.
- **C: `@vite-pwa/assets-generator`** (par do plugin; é peer opcional dele). **Dependência nova e nativa (traz o `sharp`).** Só vale se houver arte vetorial e vontade de regerar sempre.

Os testes não dependem da arte: conferem **que os arquivos existem, são PNG e têm o tamanho declarado** (lendo o cabeçalho IHDR, sem biblioteca).

### 3.3 Critérios de instalação (o que a 7a precisa deixar pronto)

Segundo a web.dev e a MDN, para o Chrome oferecer instalação o app precisa de: HTTPS (ou `localhost`), um manifesto com `name` ou `short_name`, `icons` com 192 e 512 px, `start_url` e `display` válido, e **um service worker** (exigido pelo Chrome até recentemente; **(não confirmado)** que ainda seja requisito no Chrome atual, porque a página de critérios do Lighthouse está marcada como descontinuada e não consegui abrir a página nova). **Por isso a instalação só é possível de verdade depois da 7b**, e quem confirma o que cada navegador exige hoje é a **fatia 8**, em aparelho real. Firefox no computador não instala PWA; no iPhone a instalação é pelo Safari ("Adicionar à Tela de Início"), com regras próprias (Q15 e Q18 continuam pendentes: a pessoa precisa dizer que aparelhos tem).

---

## 4. Service worker (7b)

### 4.1 Estratégia: só o shell

- **Precache** (feito na instalação, com revisão por hash do arquivo): `index.html`, os `.js` e `.css` do `dist/assets/` (nomes com hash), o `manifest.webmanifest` e os ícones. **Nada mais.**
- **Navegação** (abrir `/`, `/historico`, `/tentativas/<id>`, `/tentativas/<id>/resultado` no navegador): responde com o `index.html` do precache (é um app de página única, o roteador decide a tela). **Negação explícita:** `/api/**` NUNCA entra no fallback de navegação (`navigateFallbackDenylist`).
- **Nenhum `runtimeCaching`.** Sem rota registrada para `fetch`/XHR, o service worker **não chama `respondWith`** para chamadas à API: elas vão direto à rede, em qualquer origem (mesma origem pelo proxy ou outra origem por CORS). Isso é mais forte que "não guardar o que tem `no-store`": **nada de dados da API passa pelo cache do service worker**, nem o que não tem `no-store`. A conferência de que as respostas da API vêm com `no-store` continua sendo da API (D222) e já está provada nas verificações reais.
- **Imagens das questões: nunca** (Q11). Não há `runtimeCaching` de imagens; o pré-carregamento do app (`useImagensDaProva`) segue como é.
- **`/historico` e `/resultado`:** o **shell** abre offline (o `index.html` e o JS vêm do precache); os **dados** exigem rede, porque são chamadas à API e a regra 22 e 23 do `CLAUDE.md` mantêm resultado e histórico só na memória do React Query. Offline, o aluno vê as telas de erro que já existem ("Não foi possível carregar o resultado/histórico" com "Tentar de novo").

### 4.2 O que o aluno vê offline

| Situação                                        | O que acontece                                                                                                                                                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abre o app sem rede, com refresh token no disco | O shell carrega do precache. A restauração da sessão (`POST /auth/refresh`) falha por rede: o app mostra o estado "indisponível" que já existe (`textos.sessao.indisponivel`, com "Tentar de novo"). **Nunca desloga por falha de rede** (regra da fatia 2).                            |
| Já está numa prova e a rede cai                 | **Nada muda no SW:** a prova já carregada continua, a fila persistida (5a a 5c) guarda as escolhas e reenvia ao voltar a rede. O 0:00 segue a regra 17 (nunca finaliza no escuro).                                                                                                      |
| Fecha o app durante a prova e reabre sem rede   | O shell abre; a **tentativa não** (o `GET /tentativas/{id}` exige rede, e enunciados não ficam em disco por regra, Q8 só guarda a fila). Aparece o erro com "Tentar de novo"; a fila continua no disco até a rede voltar.                                                               |
| Sem rede em `/historico` ou `/resultado`        | Shell + erro com "Tentar de novo". **Sem dado velho.**                                                                                                                                                                                                                                  |
| Aviso "sem conexão"                             | Um `role="status"` discreto no `Layout` ("Você está sem conexão. O que depende do servidor volta quando a conexão voltar."), por `online`/`offline`. **É só uma dica** (`navigator.onLine` pode mentir; a decisão continua sendo das respostas da API). **Dúvida 10** (incluir ou não). |

### 4.3 Escrito à mão ou `vite-plugin-pwa`? (dúvida 1)

| Critério                   | **A. `vite-plugin-pwa`, `generateSW`** (recomendada)                                                                                                                                                                                                                                           | B. `vite-plugin-pwa`, `injectManifest` (SW nosso)                                                                      | C. À mão (SW nosso + pequeno plugin Vite nosso)                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Dependência nova           | `vite-plugin-pwa` 2.0.0 (dev), `workbox-build` (peer, dev) e `workbox-window` (runtime, ~poucos kB). Versão **exata**. Traz muitos pacotes transitivos do Workbox (o `npm audit` precisa continuar em 0).                                                                                      | As mesmas, e o `sw.ts` importa `workbox-precaching` e `workbox-routing` **(não confirmado: exigência de instalação)**. | **Nenhuma.**                                                                                                          |
| Compatibilidade com Vite 8 | O `peerDependencies` do 2.0.0 lista `vite ^8.0.0` (conferido no registro do npm). A 1.3.0 já anunciava "vite 8 peer dependency support". **Nunca rodei o plugin neste repositório**: a 7b começa com um teste de fumaça do build.                                                              | Idem.                                                                                                                  | Não depende.                                                                                                          |
| Risco de cache velho       | Baixo: o precache é por revisão de hash; `cleanupOutdatedCaches` é ativado por padrão no `generateSW`; ciclo de vida testado por milhões de sites.                                                                                                                                             | Baixo, e um pouco mais de código nosso.                                                                                | **Maior:** a lista de arquivos, a revisão e a limpeza são nossas; um erro aqui deixa o aluno preso numa versão velha. |
| Testabilidade              | A decisão fica em **configuração**. Torno testável extraindo a config para um módulo (`pwaConfig.ts`) que o `vite.config.ts` importa: o teste confere denylist, ausência de `runtimeCaching`, `skipWaiting` e `clientsClaim` falsos. Mais uma **conferência do `dist/sw.js` depois do build**. | A decisão cache/rede vira **função pura** testada no vitest, e o SW fica fino.                                         | Total (tudo é código nosso), mas **sem rede de proteção** do Workbox.                                                 |
| Tamanho                    | O `sw.js` e o runtime do Workbox são gerados (algumas dezenas de kB, fora do bundle do app); `workbox-window` entra no JS do app (pequeno).                                                                                                                                                    | Parecido.                                                                                                              | Menor.                                                                                                                |
| Manutenção                 | Atualizações do plugin e do Workbox (Dependabot semanal já cobre npm em `web/`).                                                                                                                                                                                                               | Idem, mais o `sw.ts`.                                                                                                  | Só nossa.                                                                                                             |

**Recomendação: A (`vite-plugin-pwa` com `generateSW`, `registerType: 'prompt'`).** É o que a Q20 já aprovou em princípio, é a opção mais testada para o risco que mais importa aqui (cache velho), e a minha preocupação com testabilidade se resolve com um módulo de configuração testado por string e com a conferência do `dist/sw.js` pós-build (seção 9). **B** só vale se a conferência do `dist/sw.js` se mostrar frágil. **C** economiza uma dependência, mas troca o risco que o Workbox já cobre por código nosso; não recomendo para um app de prova.

### 4.4 Ciclo de vida e escopo

- **Escopo:** a raiz (`/`). Registro com `registerSW` do `virtual:pwa-register` (sem registro automático em desenvolvimento: `devOptions.enabled` fica **falso**; o SW só roda no `vite preview` e em produção).
- **`install`:** faz o precache do shell. Se falhar, o worker novo é descartado e o antigo continua.
- **`activate`:** com `cleanupOutdatedCaches`, apaga os pré-caches de versões antigas (e só os do Workbox; não toca em IndexedDB nem em outro cache).
- **`skipWaiting`:** **NÃO é automático** (Q10, regra 5). O worker novo **espera** (`waiting`) até o aluno aceitar o aviso. Ao aceitar, o app manda a mensagem de "pular a espera" e recarrega a aba (é o fluxo `updateSW()` do plugin).
- **`clients.claim()`:** **NÃO usar** (`clientsClaim: false`). Motivo: a web.dev avisa que, se o service worker serve as páginas de forma diferente da rede, `clients.claim()` é problemático; e aqui o objetivo é justamente **nunca trocar o controle de uma aba em andamento**. Efeito aceito: na **primeira** instalação a aba atual só passa a ser controlada na próxima abertura (o shell offline só vale a partir daí; o aviso "pronto para abrir sem conexão" fica ligado ao `onOfflineReady`).
- **Verificação de versão nova:** o navegador checa o `sw.js` ao navegar para uma página do escopo e, no máximo, a cada 24 h em eventos funcionais; o app também chama `registration.update()` a cada hora e ao voltar o foco para a aba (barato: só baixa o `sw.js`, não troca nada).

---

## 5. Atualização: nunca durante a prova

### 5.1 A regra

O aviso "Nova versão disponível" (com "Atualizar agora" e "Depois") só aparece quando o app está numa **rota segura** e **sem prova em andamento nem fila pendente**. "Atualizar agora" é um **pedido do aluno**; nada atualiza sozinho.

### 5.2 Como o app sabe que está em prova ("seguro" = nenhuma destas condições)

1. **Esta aba está na tela da prova**: rota `/tentativas/:id` com a tentativa `EM_ANDAMENTO` (inclui o 0:00, a confirmação do finalizar e o "Tentar de novo" do finalizar). A tela final **ainda conta como prova** até o aluno sair dela (a fila só é apagada ao sair, D273). Implementação prevista: um contexto pequeno (`emProva`), ligado e desligado pelo `TelaDaProva` na montagem e na saída de verdade (o mesmo gancho que a 5c usa, `useAoSairDeVerdade`).
2. **Há respostas pendentes** da conta atual (`pendentesDaConta`, que o contexto de autenticação já oferece para o logout, D274), mesmo que o aluno tenha saído da tela da prova.
3. **Outra aba tem uma prova**: a consulta `navigator.locks.query()` (Web Locks, as travas `prova:<contaId>:<tentativaId>` da 5b) mostra trava **mantida ou pedida** com nome que começa por `prova:`. Assim a aba que está no Painel **não** atualiza o app por baixo da aba que está na prova (todas as abas da mesma origem são controladas pelo mesmo service worker). **Sem Web Locks não há essa proteção** (como a 5b, sem aviso para o aluno): nesse caso o app aplica só as condições 1 e 2.

As três condições são avaliadas **no momento de mostrar o aviso e de novo no clique** (corrida: o aluno pode iniciar uma prova entre os dois). A decisão é uma **função pura** `podeOferecerAtualizacao({emProvaNestaAba, pendentes, outraAbaEmProva, temWebLocks})`, testada com tabela.

### 5.3 Como uma versão nova NÃO troca o código no meio de uma tentativa

- Sem `skipWaiting` e sem `clients.claim()`, o worker novo **fica esperando** e nenhuma aba existente muda de controlador. O código em memória de uma prova em andamento é sempre o que ela carregou.
- Só com o aceite (em rota segura) o worker novo assume e a aba recarrega.
- **Risco residual 1 (aceito e documentado):** o aluno **fecha todas as abas durante uma prova e reabre**: o worker novo (que esperava) assume e a prova é **retomada com o código novo**. É a retomada normal da 5, mas exige que **os formatos do IndexedDB (`fila`, `marcas`, banco v2) continuem legíveis entre versões**. Regra nova para as próximas fatias: mudança no formato do disco precisa ser retrocompatível, ou subir a versão do banco com migração. A 7b acrescenta um **teste de leitura de registros no formato atual** como rede de proteção (os registros já são validados na leitura, D268).
- **Risco residual 2:** hoje não há `import()` dinâmico, então não existe "pedaço" de JS que uma aba antiga tente buscar depois de uma publicação. Se alguma fatia futura dividir o código, a aba antiga pode pedir um arquivo que o `cleanupOutdatedCaches` e o deploy já tiraram. Fica registrado como regra: **dividir o código exige repensar a atualização**.

### 5.4 Interação com a fila persistida e com a trava de uma aba por prova

- A fila (5a a 5c) e as marcas **não são tocadas** pelo service worker: ele não vê IndexedDB e não intercepta `/api`.
- O **logout** com pendentes continua perguntando (D274); o aviso de atualização não substitui nem adianta isso.
- A trava de uma aba por prova **é a fonte da verdade** para "há prova aberta em alguma aba" (condição 3); o aviso é só um leitor dela. O aviso **nunca** pede, rouba nem solta trava.

### 5.5 Onde o aviso aparece e como é

Um componente no `Layout`, fora do `main`, com `role="status"` (leitor de tela anuncia sem tirar o foco), texto em `textos.ts`, botões "Atualizar agora" e "Depois" (alvos de 44 px). "Depois" guarda a escolha **só na memória** da aba (volta a perguntar na próxima abertura). Nunca há `aria-live` por segundo, nem foco roubado. O mesmo cuidado vale para o aviso "pronto para abrir sem conexão" (`onOfflineReady`): **também suprimido em prova**.

---

## 6. CSP (7a)

### 6.1 Política proposta (diretiva por diretiva)

Exemplo para um front na mesma origem da API (a lista de origens entra por variáveis de build, dúvidas 3 e 4):

```
default-src 'self';
script-src 'self';
style-src 'self';
img-src 'self' <IMAGENS_ORIGENS>;
connect-src 'self' <API_ORIGEM>;
font-src 'self';
object-src 'none';
base-uri 'none';
form-action 'self';
frame-ancestors 'none';
manifest-src 'self';
worker-src 'self'
```

| Diretiva           | Valor                       | Por quê                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default-src`      | `'self'`                    | Fallback para as diretivas de busca que não listamos (MDN: `default-src` é o fallback de todas as de busca não listadas).                                                                                                                                                                                                                                            |
| `script-src`       | `'self'`                    | **Sem `'unsafe-inline'` e sem `'unsafe-eval'`.** O build do Vite tem **um `<script type="module" src>` externo**, então **não precisa de nonce nem de hash**. Sem `'strict-dynamic'` (não há carregamento dinâmico de script). Sem `data:` (o guia do Vite avisa que `data:` em `script-src` permite injetar script).                                                |
| `style-src`        | `'self'`                    | O CSS do build sai em arquivo (`<link rel="stylesheet">`). O React aplica `style` por CSSOM (`elemento.style.prop`), que a CSP **não** bloqueia; e o app não usa `style={...}` hoje (o guarda da 7a o mantém assim, ver 9). **No `vite dev`** o Vite injeta `<style>` e script de "refresh" inline: a CSP **não** é aplicada no dev (só no `preview` e em produção). |
| `img-src`          | `'self' <IMAGENS_ORIGENS>`  | As imagens de questão vêm de `https` dos hosts de `IMAGENS_HOSTS_PERMITIDOS`. **A lista exata é a dúvida 3.** Sem `data:` (o Vite embute assets pequenos como `data:`; a 7a coloca `build.assetsInlineLimit: 0` ou prova que não há asset embutido, para nunca precisar de `data:`). Sem `http:`.                                                                    |
| `connect-src`      | `'self' <API_ORIGEM>`       | `fetch` à API. Com a API na mesma origem (`VITE_API_BASE_URL` vazio), basta `'self'`. Com outra origem, a origem **exata** (nunca `https:` nem `*`). **Dúvida 4.** Cobre também o `fetch` do service worker.                                                                                                                                                         |
| `font-src`         | `'self'`                    | Hoje não há fonte nenhuma; fica fechado.                                                                                                                                                                                                                                                                                                                             |
| `object-src`       | `'none'`                    | Sem `<object>`, `<embed>` nem `<applet>` (recomendação padrão de CSP estrita).                                                                                                                                                                                                                                                                                       |
| `base-uri`         | `'none'`                    | O app não usa `<base>`; impede que um `<base>` injetado reescreva os caminhos relativos. **(Ressalva:** se o roteador ou o plugin passarem a precisar de `<base>`, vira `'self'`.)                                                                                                                                                                                   |
| `form-action`      | `'self'`                    | Os formulários são tratados por JavaScript (`preventDefault`), mas, se algum dia um enviar de verdade, só para a própria origem. (`'none'` também serve; escolhi `'self'` para não quebrar por engano.)                                                                                                                                                              |
| `frame-ancestors`  | `'none'`                    | O app não pode ser embutido em `<iframe>` (clickjacking). **Só vale como CABEÇALHO**: a MDN diz que a diretiva não é suportada em `<meta>`, e que **não** cai em `default-src`. Reforça o `X-Frame-Options: DENY` para navegadores antigos.                                                                                                                          |
| `manifest-src`     | `'self'`                    | O `manifest.webmanifest` é da própria origem (cai em `default-src` se ausente; explícito por clareza).                                                                                                                                                                                                                                                               |
| `worker-src`       | `'self'`                    | O `sw.js` é da própria origem (cai em `child-src`, depois `script-src`, depois `default-src`; explícito por clareza).                                                                                                                                                                                                                                                |
| **Só em produção** | `upgrade-insecure-requests` | Promove `http:` para `https:` em subrecursos. Não vai para o `preview` local (que é `http`). Decisão do Módulo 17.                                                                                                                                                                                                                                                   |

**Não propostos agora:** `require-trusted-types-for 'script'` (o app não tem destino perigoso de HTML, o conversor das seis marcas já elimina o `innerHTML`; Trusted Types fica como endurecimento futuro) e `report-uri`/`report-to` (**não há endpoint de relatório** e criar um é mudança de backend: dúvida 8).

### 6.2 O que o Vite injeta e se exige nonce ou hash

- Em **produção**, `vite build` entrega `index.html` com `<script type="module" crossorigin src="/assets/...js">`, `<link rel="stylesheet" crossorigin href="/assets/...css">` e `<link rel="modulepreload">`: **tudo externo e da mesma origem**. **Não exige nonce nem hash.** O Vite tem a opção `html.cspNonce` (injeta `nonce` em `<script>`, `<style>` e nos `<link>` de CSS e de preload, mais um `<meta property="csp-nonce" nonce="PLACEHOLDER">` que o servidor teria de trocar **por requisição**), mas ela só faz sentido com servidor que renderiza o HTML a cada resposta. **Não usar nonce**: o host é estático.
- O `vite-plugin-pwa` injeta `<link rel="manifest">` e o registro do SW pelo **módulo do app** (`virtual:pwa-register`), **não por script inline** (a conferir no `dist/` da 7b; **(não confirmado)** para a versão 2.0.0, daí a conferência pós-build).
- **Imagens embutidas:** pelo guia do Vite, assets pequenos viram `data:` por padrão; a 7a desliga (`assetsInlineLimit: 0`) para a política poder dispensar `data:`.
- **Dev:** o plugin do React injeta um script inline de "refresh" e o Vite injeta `<style>`: a CSP **não é aplicada no `vite dev`**, só no `preview` (que serve o `dist/`).

### 6.3 Modo só relatório primeiro, ou direto? (dúvida 8)

`Content-Security-Policy-Report-Only` não bloqueia nada e **só ajuda se alguém recebe os relatórios**; aqui **não existe coletor** (e o `<meta>` nem suporta o modo só relatório, segundo a MDN). **Recomendação: aplicar a política direto (modo que bloqueia) no `vite preview` e nos testes**, onde ela é pequena, conhecida e testada; e a fatia 8 acrescenta um teste de navegador que falha se houver `securitypolicyviolation`. Para o **primeiro deploy real** (Módulo 17), o responsável pode preferir um ensaio em `Report-Only` com a console aberta: é uma troca de uma linha no host.

### 6.4 Como testar a CSP sem navegador

- **Teste de string da política** (`politicaCsp.ts` exporta uma função pura que monta a política a partir das origens): confere cada diretiva obrigatória, que `script-src` e `style-src` **não** contêm `'unsafe-inline'`, `'unsafe-eval'`, `*`, `data:` nem `https:` solto, que `object-src` é `'none'` e `frame-ancestors` é `'none'`, e que `<IMAGENS_ORIGENS>` e `<API_ORIGEM>` só aceitam origens `https://host[:porta]` (ou `http://localhost...` só fora de produção).
- **Teste do `index.html`** (fonte e `dist/`): nenhum `<script>` sem `src`, nenhum `<style>`, nenhum atributo `on*=`, todo `src`/`href` de `script` e `link` é da mesma origem.
- **Conferência no `dist/`** depois do build (`scripts/conferir-dist.mjs`, Node puro).
- **`curl` no `vite preview`**: confere que os cabeçalhos saem (seção 9).
- O que **não** se prova sem navegador: que o app **funciona** sob a política (nenhuma violação em tempo de execução). Isso é da fatia 8.

---

## 7. Cabeçalhos de segurança (7a)

### 7.1 O que pedir (para o HTML e os arquivos do front)

| Cabeçalho                    | Valor proposto                                                                                              | Observação                                                                                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`    | a política da seção 6                                                                                       | Como **cabeçalho** (não `<meta>`).                                                                                                                                                                    |
| `X-Content-Type-Options`     | `nosniff`                                                                                                   | Igual ao que a API já envia (D127).                                                                                                                                                                   |
| `X-Frame-Options`            | `DENY`                                                                                                      | Reforço para navegadores sem `frame-ancestors`.                                                                                                                                                       |
| `Referrer-Policy`            | `no-referrer`                                                                                               | As rotas do app têm o id da tentativa; nada precisa de `Referer`. (As imagens já são pedidas com `referrerPolicy: no-referrer`, D251.) **Dúvida 9** (alternativa: `strict-origin-when-cross-origin`). |
| `Permissions-Policy`         | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()` | O app não usa nenhum desses recursos: nega todos. Lista a revisar na implementação contra a documentação atual.                                                                                       |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                               | Isola a janela. Não usar `Cross-Origin-Embedder-Policy` (quebraria imagens de outra origem sem `CORP`).                                                                                               |
| `Strict-Transport-Security`  | **só em produção com HTTPS:** `max-age=31536000; includeSubDomains` (sem `preload`)                         | **Não vai no arquivo neutro de teste**; decisão do Módulo 17.                                                                                                                                         |

### 7.2 `Cache-Control` do front

| Arquivo                                 | Valor proposto                        | Motivo                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html` e a navegação              | `no-cache` (revalida sempre)          | O HTML aponta para os JS e CSS com hash; se ficasse preso, o aluno veria a versão velha. `no-cache` guarda mas **revalida**.                                                                                                                                                                                                                        |
| `sw.js`                                 | `no-cache` (nunca `max-age` longo)    | Um `sw.js` preso num cache do host ou do CDN impede a atualização. A web.dev diz que, desde o Chrome 68, o navegador ignora o cache HTTP ao checar o script do service worker, **mas** isso não protege contra um proxy ou CDN no meio e não vale em todos os navegadores **(não confirmado: a página do Workbox sobre implantação não foi lida)**. |
| `manifest.webmanifest`                  | `no-cache`                            | Pequeno; mudanças de nome e ícone chegam rápido.                                                                                                                                                                                                                                                                                                    |
| `assets/*` (JS e CSS com hash)          | `public, max-age=31536000, immutable` | O nome muda quando o conteúdo muda.                                                                                                                                                                                                                                                                                                                 |
| ícones sem hash (`icone-192.png`, etc.) | `public, max-age=86400`               | Mudam raramente; um dia basta.                                                                                                                                                                                                                                                                                                                      |

(As respostas da **API** já levam `no-store`; isso é independente e continua.)

### 7.3 QUEM serve esses cabeçalhos (dúvida 5)

| Opção                                                                | Como funciona                                                                                                                                                                                                                                                                                                                           | Exige do backend                                                                                                                                                                                                                                             | Limites                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Servidor estático ou proxy do deploy (recomendada, é a Q16)**   | O `web/` entrega **um arquivo neutro** (uma única fonte em TypeScript, exportada para `dist/_headers` no formato de Netlify e Cloudflare Pages e para um trecho `nginx` em `dist/cabecalhos.nginx.conf`); no `vite dev`/`preview` o Vite serve os mesmos valores por `server.headers`/`preview.headers`. O host do Módulo 17 só aplica. | **Nada.** Só que o front e a API combinem as origens (CORS e `connect-src`).                                                                                                                                                                                 | Depende de o host escolhido aceitar cabeçalhos (todos os comuns aceitam). **O host ainda não existe**, então o formato final é conversão do Módulo 17.                                                                                                         |
| **B. O próprio Spring serve o `dist/`**                              | Copiar o `dist/` para os recursos estáticos do Spring e um filtro que acrescenta os cabeçalhos.                                                                                                                                                                                                                                         | **Muda o backend:** hoje `spring.web.resources.add-mappings: false`, as rotas desconhecidas dão 404 no formato da API, e a CSP/`Cache-Control` do HTML iriam para a cadeia de segurança. Seria uma **tarefa de backend própria, com plano e sua aprovação.** | Junta duas implantações (front e API) numa só, o que o desenho atual evita; a cadeia atual manda `no-store` em tudo, o que quebraria o cache de `assets/*`.                                                                                                    |
| **C. `<meta http-equiv="Content-Security-Policy">` no `index.html`** | A CSP vai dentro do HTML.                                                                                                                                                                                                                                                                                                               | Nada.                                                                                                                                                                                                                                                        | A MDN diz que o `<meta>` **não suporta todos os recursos**: `frame-ancestors` não funciona nele e não há modo só relatório; **não** serve para `X-Content-Type-Options`, `COOP`, `Cache-Control` nem `Referrer-Policy` por cabeçalho. Só como **complemento**. |

**Recomendação: A.** Uma única fonte em `web/`, testada, que o host aplica; **nenhuma mudança no backend**. Nesta fatia, **não** usar o `<meta>` (a política duplicada em dois lugares dá divergência, e o `frame-ancestors` só vale por cabeçalho). Se quiser um segundo cinto, o `<meta>` pode entrar **depois**, gerado da mesma fonte e testado para ser igual.

---

## 8. Divisão em sub-fatias, critério de pronto, estimativa e riscos

Estimativa em **minutos de MÁQUINA**, já somando **+25%** (sabotagens refeitas, `verificar` repetido e espera de CI dentro). Cada sub-fatia termina com **PARADA** (PR contra a `develop`, relatório completo e sua revisão).

### 8.1 Fatia 7a: manifesto, ícones, CSP e cabeçalhos

**Entra:** `web/public/` com o manifesto e os ícones (e `scripts/gerar-icones.mjs` se a dúvida 7 for a opção A); `web/seguranca/` (ou `src/seguranca/`) com `politicaCsp.ts` e `cabecalhos.ts` (funções puras, uma única fonte); `vite.config.ts` aplicando os cabeçalhos no `preview` (e **sem CSP no `dev`**); `index.html` com `theme-color`, `icon`, `apple-touch-icon` e `manifest`; `scripts/conferir-dist.mjs` (Node puro) chamado no fim do `verificar`; `dist/_headers` e `dist/cabecalhos.nginx.conf` gerados; guardas; testes; documentação. **Sem service worker, sem dependência nova** (se a dúvida 7 não for a C).

**Pronto quando:** (1) o manifesto lido pelo teste tem os campos e ícones da seção 3 e os PNG existem com o tamanho declarado; (2) a política CSP passa no teste de string e nenhuma diretiva tem `'unsafe-inline'`, `'unsafe-eval'`, `*`, `data:`; (3) o `index.html` (fonte e `dist/`) não tem script nem estilo inline nem `on*=`; (4) `curl` no `vite preview` mostra os cabeçalhos da seção 7 no HTML, o `Cache-Control` certo por tipo de arquivo e o `content-type` do manifesto; (5) `npm run verificar` limpo 2 vezes seguidas, CI verde, `npm audit` em 0; (6) sabotagens derrubando o teste certo.

| Etapa                                                                   | Base | Com +25% |
| ----------------------------------------------------------------------- | ---- | -------- |
| Código (manifesto, ícones, política, cabeçalhos, script de conferência) | 28   | 35       |
| Testes                                                                  | 28   | 35       |
| Sabotagens (6 a 8, com refazer)                                         | 14   | 18       |
| `vite preview` + `curl` (o que dá sem navegador)                        | 10   | 13       |
| Docs                                                                    | 9    | 11       |
| `verificar` 2x, PR, CI, relatório                                       | 20   | 25       |
| **Total 7a**                                                            | 109  | **~137** |

**Riscos da 7a:** (a) a CSP quebra algo que só aparece no navegador (não dá para provar aqui: fatia 8); (b) a lista de origens de imagem e de API ainda não existe para produção (dúvidas 3 e 4), então a política tem **modelos** com variáveis de build; (c) ícones provisórios (dúvida 7); (d) `assetsInlineLimit: 0` pode aumentar o número de arquivos (efeito pequeno).

### 8.2 Fatia 7b: service worker do shell, atualização e tela offline

**Entra:** `vite-plugin-pwa` e `workbox-window` (dúvida 1), `pwaConfig.ts`, o registro (`registrarServiceWorker`), o armazenamento do estado "tem versão nova" (só memória), a função pura `podeOferecerAtualizacao`, o contexto `emProva` ligado ao `TelaDaProva`, o componente do aviso no `Layout`, o aviso "sem conexão" (dúvida 10), a extensão do `conferir-dist.mjs` (lê `dist/sw.js`), guardas, testes, documentação. **Muda também o `CLAUDE.md`** (a regra nova do SW) e o `vite.config.ts`.

**Pronto quando:** (1) o `dist/sw.js` não referencia `/api`, não tem `runtimeCaching`, `skipWaiting`/`clientsClaim` falsos e tem a negação de `/api`; (2) o precache lista só arquivos do shell (HTML, JS, CSS, manifesto, ícones); (3) a função de decisão do aviso passa na tabela completa (em prova, fila pendente, trava de outra aba, sem Web Locks, rota segura); (4) o teste de tela prova que o aviso **não** aparece na prova, na tela final nem com fila pendente e que aparece no Painel, no histórico e no resultado; (5) o teste de leitura de registros do IndexedDB no formato atual passa; (6) `npm run verificar` 2x limpo, CI verde, `npm audit` em 0; (7) sabotagens (mínimo 8) derrubando o teste certo; (8) `curl` no `vite preview` mostra `sw.js` com `Cache-Control: no-cache` e o `Service-Worker-Allowed`/`content-type` corretos.

| Etapa                                                             | Base | Com +25% |
| ----------------------------------------------------------------- | ---- | -------- |
| Código (config, registro, decisão, contexto, componente, offline) | 38   | 48       |
| Testes                                                            | 40   | 50       |
| Sabotagens (8 a 12, com refazer)                                  | 22   | 28       |
| `vite preview` + `curl` + teste de fumaça do plugin no Vite 8     | 12   | 15       |
| Docs                                                              | 10   | 13       |
| `verificar` 2x, PR, CI, relatório                                 | 20   | 25       |
| **Total 7b**                                                      | 142  | **~179** |

**Riscos da 7b:** (a) **cache velho** prende o aluno numa versão antiga: mitigado por precache com hash, `cleanupOutdatedCaches`, `sw.js` sem cache e a conferência do `dist/`; (b) o plugin 2.0.0 com **Vite 8** nunca foi rodado aqui: o teste de fumaça do build é o primeiro passo, e se falhar, **PARA** e pergunta; (c) uma atualização no meio da prova: mitigado pelas três condições e pelo `waiting` sem `skipWaiting` (riscos residuais 1 e 2 da seção 5.3); (d) Web Locks ausente deixa a condição 3 sem efeito (como a 5b); (e) o SW só roda em `vite preview`/produção, então **o comportamento real do ciclo de vida só se prova na fatia 8**.

### 8.3 Total

**7a ~137 min + 7b ~179 min = ~316 min** (2 PRs, cada um com PARADA e relatório completo na primeira entrega).

---

## 9. Testes, sabotagens, API real e o que fica para a fatia 8

### 9.1 Testes previstos (vitest, **sem biblioteca nova**)

- **Manifesto:** o teste lê `web/public/manifest.webmanifest` (ou o objeto da `pwaConfig`) e confere `name`, `short_name`, `start_url`, `scope`, `id`, `display: standalone`, `lang: pt-BR`, cores, ausência de `orientation`, ícones 192, 512 e 512 `maskable`, e que os arquivos existem com a largura e a altura declaradas (lendo o IHDR do PNG com `node:fs`, sem biblioteca).
- **Política CSP (string):** funções puras `montarPoliticaCsp` e `montarCabecalhos`; tabela de diretivas obrigatórias; proibidos (`'unsafe-inline'`, `'unsafe-eval'`, `*`, `data:` em `script-src`, `https:` solto); origens malformadas e `http:` fora de desenvolvimento são recusadas; `frame-ancestors 'none'` e `object-src 'none'`; HSTS **só** na versão de produção.
- **Guardas** (acréscimo ao `guarda.test.ts`): `index.html` sem script nem estilo inline nem `on*=`; nenhum `style=` em `src/` (a CSP `style-src 'self'` depende disso); **nenhum arquivo de `src/` além do registro** fala com `serviceWorker`; o **código do SW e a configuração** não citam `/api`, `resultado` nem `historico`; `src/seguranca/` não importa `fila/`, `resultado/` nem `historico/`; `tempoGastoMs` continua banido (a regra da 6b varre os arquivos novos).
- **Conferência do `dist/` (pós-build, no `verificar`):** `index.html` sem inline; todo script e link da mesma origem; `manifest` válido e ícones existentes; `sw.js` sem `/api`, sem `runtimeCaching`, sem `skipWaiting` incondicional e sem `clientsClaim`; lista de precache só com arquivos do shell; `_headers` igual à política da fonte única.
- **Lógica pura do SW (decisão cache/rede):** com `generateSW` a decisão é configuração; o teste confere o objeto de configuração (denylist casa `/api/v1/...` e `/api`, não casa `/historico`; `runtimeCaching` ausente; `globPatterns` só do shell). **Se a dúvida 1 for B, a decisão vira função pura `decidir(request)` testada com tabela.**
- **Regra "sem aviso de atualização na prova":** tabela da função `podeOferecerAtualizacao`; teste de tela (com msw, sem navegador): o aviso **aparece** no Painel, no histórico e no resultado, e **não aparece** na prova (nem no 0:00, nem na tela final, nem com fila pendente em outra rota, nem com a trava de outra aba simulada por um `LockManager` de mentira, como `criarGerenciadorDeMentira` de `ajudas.ts`); a segunda checagem **no clique** (a prova começou depois do aviso).
- **Rede de proteção do disco:** registros de `fila`/`marcas` no formato atual continuam sendo lidos (D268).

### 9.2 Sabotagens previstas (mínimo 8; cada uma só vale se o teste CERTO falhar, com a saída bruta guardada)

1. Acrescentar `runtimeCaching` (ou tirar o `navigateFallbackDenylist`) para a API: o teste de configuração e a conferência do `dist/sw.js` devem cair.
2. `'unsafe-inline'` ou `'unsafe-eval'` em `script-src`: o teste de string da CSP.
3. Tirar `frame-ancestors` ou `object-src`: o teste de string da CSP.
4. Um `<script>` inline no `index.html`: a guarda e a conferência do `dist/`.
5. Manifesto sem o ícone de 512 px, ou com `display` diferente de `standalone`: o teste do manifesto.
6. Aviso de atualização aparece na tela da prova (tirar a condição 1): o teste de tela e a tabela da função.
7. Aviso aparece com fila pendente (tirar a condição 2): idem.
8. Aviso ignora a trava de outra aba (tirar a condição 3): o teste com o `LockManager` de mentira.
9. `skipWaiting: true` ou `clientsClaim: true` na configuração: o teste de configuração e a conferência do `dist/sw.js`.
10. `sw.js` com `Cache-Control: max-age` longo no arquivo de cabeçalhos: o teste de cabeçalhos.
11. Um arquivo do manifesto apontando para um ícone que não existe: a conferência do `dist/`.
12. A política com `https:` solto em `img-src` ou `connect-src`: o teste de string da CSP.

As que tocam guarda, configuração do build ou o `dist/` rodam pelo `npm run verificar` **completo** (como na 6b).

### 9.3 API real: o que dá e o que NÃO dá para provar sem navegador

**Dá** (no padrão de sempre: MySQL descartável, segredos aleatórios, um banco por semente): (a) com a API real e o front servido pelo `vite preview` na origem de teste, `curl` mostra os cabeçalhos do front, o `Cache-Control` de cada tipo de arquivo, o `content-type` do manifesto e do `sw.js`, e a CSP exata; (b) **CORS do preflight** da origem do `preview` contra a API (`app.cors.allowed-origins`), com `Access-Control-Expose-Headers` incluindo `Date` e `Retry-After`; (c) as respostas da API continuam com `Cache-Control: no-store` em signin, refresh, lista, tentativa e resultado (D222); (d) a **origem real das imagens da semente** casa com a lista de `img-src` montada (a semente fictícia usa `imagemUrl`? se não usar, o roteiro cria uma questão com imagem de teste); (e) varredura de que o `dist/` e os arquivos de configuração **não contêm** token, e-mail, nome nem `tempoGastoMs`.
**NÃO dá:** instalar o app, registrar e ativar o service worker, atualizar de verdade, abrir sem rede, ver violações de CSP em execução, o comportamento de `navigator.locks` entre abas reais, `beforeinstallprompt`, Lighthouse e qualquer coisa de celular.

### 9.4 O que fica para a fatia 8 (navegador real e aparelhos)

Instalar de verdade (Chrome Android e Safari iPhone, conforme Q15 e Q18); **offline real** (shell abrindo, prova em andamento com a rede caindo, reabrir sem rede); **atualização real** (publicar uma versão nova com o app aberto e conferir que o aviso só aparece em rota segura e que a prova em andamento não muda); nenhuma violação de CSP em execução (ouvindo `securitypolicyviolation`); `sw.js` realmente revalidado; Lighthouse e a checagem de instalabilidade atual (o que cada navegador exige hoje, inclusive se o service worker ainda é requisito); `navigator.locks.query()` entre abas reais; botão Voltar depois do logout; foco e leitor de tela do aviso.

---

## 10. Decisões que preciso que você tome (dúvidas numeradas)

**1. Biblioteca de PWA ou service worker à mão (dependência nova).**
Opções: **A** `vite-plugin-pwa` 2.0.0 com `generateSW` (+ `workbox-build` e `workbox-window` 7.4.1, versões exatas; **recomendada**); **B** `vite-plugin-pwa` com `injectManifest` (SW nosso); **C** SW nosso e plugin Vite nosso, sem dependência.
Recomendo **A**: é o que a Q20 já aprovou, é o mais testado para o risco que mais importa (cache velho) e a minha necessidade de testar a decisão se resolve com um módulo de configuração e a conferência do `dist/sw.js`.
Custo de errar: **A errada** = dependência e muitos pacotes transitivos que talvez não precisássemos (reversível: o plano de remoção é apagar o plugin e voltar ao SW à mão); **C errada** = risco de cache velho no celular de um aluno em dia de prova, que é o pior caso desta fatia. **Aprova instalar na 7b com versão exata? (a 7a não instala nada.)**

**2. O plugin 2.0.0 com Vite 8.**
O `peerDependencies` do plugin lista Vite 8, mas **nunca o rodei aqui**. Opções: **A** confiar e começar a 7b por um teste de fumaça do build (recomendada: se falhar, PARO e pergunto); **B** fixar uma versão anterior que a comunidade já testou em Vite 8 (a 1.3.0 anunciou o suporte). Custo de errar: tempo perdido na 7b, sem risco para o aluno.

**3. Origem das imagens de questão (`img-src`).**
Opções: **A** lista de origens por variável de build (`VITE_IMAGENS_ORIGENS`), igual à `IMAGENS_HOSTS_PERMITIDOS` do backend (**recomendada**); **B** `https:` amplo (política mais fraca, nunca quebra uma imagem); **C** só `'self'` (se as imagens forem servidas pela mesma origem do front).
Preciso saber **onde as imagens ficam em produção** (o contrato deixa para o Módulo 17). Recomendo **A**, com lista vazia = só `'self'` e **falha clara na subida do `preview`** se a variável tiver origem malformada.
Custo de errar: lista errada = **imagens de questão bloqueadas** (visível e sem perda de dados: a questão continua respondível, D251); `https:` amplo = defesa em profundidade a menos para sempre.

**4. Origem da API (`connect-src`).**
Opções: **A** derivar de `VITE_API_BASE_URL` no build: vazio = `'self'` (mesma origem, com proxy ou balanceador), preenchido = a origem exata (**recomendada**); **B** `https:` amplo. Preciso saber **se em produção a API fica na mesma origem do front**. Custo de errar: `connect-src` errado = **o app inteiro sem rede** (grave, mas aparece no primeiro teste real; por isso a fatia 8 o confere).

**5. Quem serve os cabeçalhos.**
Opções: **A** servidor estático ou proxy do deploy, com **arquivo neutro** (`_headers` e trecho `nginx`) gerado de uma fonte única, como na Q16 (**recomendada**); **B** o Spring serve o `dist/` (**muda o backend: exige o seu aprovo e um plano próprio**); **C** `<meta>` (incompleto, só complemento).
Preciso saber **que host você pensa usar** no Módulo 17 (a parte de nuvem está adiada) para escolher os formatos exportados. Custo de errar: **nada aplicado = sem `frame-ancestors`, sem `COOP` e sem `Cache-Control` certo no `sw.js`** (o que atrapalha a atualização).

**6. Política de atualização.**
Opções: **A** `prompt` sem `skipWaiting` automático; o aluno aceita; ao aceitar manda "pular a espera" e recarrega; sem `clients.claim()`; checagem de versão a cada hora e ao voltar o foco (**recomendada, é a Q10**); **B** nunca pular a espera (só atualiza quando fecham todas as abas: mais seguro, mas o aluno pode ficar semanas numa versão velha); **C** `autoUpdate` (descartada: viola a regra 5).
Custo de errar: **A com condição de prova mal feita** = atualização no meio da prova (o pior cenário; por isso são três condições, tabela de teste e a segunda checagem no clique); **B** = correção urgente que não chega.

**7. Ícones, nome curto e cores.**
Opções: **A** ícones **provisórios** gerados por script nosso (Node puro, sem dependência) agora, e você troca pela arte final depois (**recomendada**); **B** você entrega a arte (PNG quadrado de pelo menos 512 x 512; se tiver, uma versão com margem para maskable) antes da 7a; **C** `@vite-pwa/assets-generator` (dependência nova com binário nativo).
Confirmar também: `short_name` = **Simulados**, `theme_color` = **#0b1f3a** (o cabeçalho de hoje), `background_color` = **#ffffff**.
Custo de errar: arte provisória no beta (reputação, não segurança); trocar depois é copiar 4 arquivos.

**8. CSP: direto ou só relatório primeiro?**
Opções: **A** aplicar já bloqueando no `preview` e nos testes (**recomendada**) e, na fatia 8, falhar o teste de navegador em qualquer violação; **B** `Report-Only` primeiro; **C** as duas ao mesmo tempo. **Não há coletor de relatórios** (criá-lo é mudança de backend, fora desta fatia) e o `<meta>` nem suporta `Report-Only`, então o modo só relatório só teria valor com a console aberta de quem testa.
Custo de errar: **bloquear algo legítimo** (aparece nos testes da fatia 8, antes de aluno real); **relatório sem coletor** = falsa sensação de que alguém está vendo.

**9. `Referrer-Policy` e `Cross-Origin-Opener-Policy`.**
Recomendo `no-referrer` e `same-origin`. Alternativa: `strict-origin-when-cross-origin`. Custo de errar: baixo (um cabeçalho em uma linha).

**10. Aviso de "sem conexão" na 7b.**
Incluir um `role="status"` discreto por `online`/`offline` (recomendado, pequeno), ou deixar só as telas de erro de hoje. Custo de errar: o aluno fica sem explicação quando está sem rede (pequeno), ou o aviso mente (`navigator.onLine` pode errar; por isso é só uma dica).

**11. Estender o `verificar` e o CI com a conferência do `dist/`.**
Acrescentar `node scripts/conferir-dist.mjs` ao fim do `npm run verificar` (a 7a) e a extensão do `sw.js` (a 7b). **O CI roda o mesmo `verificar`**, então nada novo no `ci.yml`. Custo de errar: o `verificar` fica alguns segundos mais lento.

**12. Duas sub-fatias com PARADA cada.**
Recomendo **7a e depois 7b**, cada uma com PR, relatório completo e a sua revisão (a 7b é a de maior risco e só começa depois do merge da 7a). Custo de errar: uma fatia única mistura CSP e service worker, e um defeito num esconde o outro.

**13. Regra futura sobre o formato do disco e a divisão do código.**
Aceita registrar como regra do `CLAUDE.md` (a 7b) que **mudança no formato do IndexedDB precisa ser retrocompatível (ou migrada)** e que **dividir o código em pedaços exige repensar a atualização**? Custo de errar: uma fatia futura quebra a retomada de uma prova depois de uma atualização, sem teste que avise.

**Itens que continuam sem dono (já listados, não são desta fatia):** texto alternativo das imagens (bloqueio do beta, D251); decisão de LGPD para menores (D24); aparelhos disponíveis para a fatia 8 (Q18: o responsável ainda precisa dizer se tem Android e iPhone); host e HTTPS/HSTS do Módulo 17.

---

## 11. Documentos que a implementação vai alterar

- **Contrato (`etec/docs/contrato-api-fase1.md`):** a próxima decisão livre é a **D283**. Propostas: **D283** (manifesto e ícones), **D284** (service worker só do shell: sem `/api`, sem `runtimeCaching`, sem imagens; `generateSW` com `prompt`, sem `skipWaiting` automático e sem `clients.claim()`), **D285** (a atualização nunca na prova: as três condições), **D286** (a CSP e os cabeçalhos como fonte única neutra, quem serve, e o `Cache-Control` do `sw.js`). Linha no histórico das versões e o cabeçalho "Decisões D1 a D…". **Nenhuma rota e nenhum campo novos**: o `openapi.json` não muda.
- **`CLAUDE.md` (seção 13):** regra **24** (PWA e CSP: o SW só guarda o shell, nunca `/api`; CSP sem `unsafe-inline` e sem `unsafe-eval`; nada de `style={...}` nem script inline; formatos do disco retrocompatíveis; dividir o código exige repensar a atualização). A regra 5 ganha a referência cruzada.
- **`etec/docs/sprint4-respostas-aprovadas.md`:** a fatia 7 (7a e 7b) e a próxima numeração; notas de Q10, Q11 e Q16 como aplicadas.
- **`README.md` e `web/README.md`:** a 7a e a 7b prontas e o que falta (fatia 8, texto alternativo das imagens, LGPD, Módulo 17); como rodar o `vite preview` com os cabeçalhos; a rota **continua NÃO pronta para alunos reais**.
- **`memoria.md`:** seções da 7a e da 7b, o critério para a fatia 8 (seção 9.4) e os riscos residuais da seção 5.3.
- **`web/docs/plano-fatia7-pwa-csp-cabecalhos.md`** (este arquivo): o estado vira "7a pronta" e "7b pronta".
- **Sem Postman:** não há endpoint novo.

---

## 12. Fontes consultadas

Páginas lidas (ou resumidas pelo leitor de páginas) em 2026-12-09. Onde a página não confirmou algo, o plano diz **(não confirmado)**.

- web.dev, "What does it take to be installable?": https://web.dev/articles/install-criteria
- web.dev, "Add a web app manifest": https://web.dev/add-manifest
- MDN, "Making PWAs installable": https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_Installable
- Chrome for Developers, Lighthouse "installable manifest" (marcada como descontinuada; a página nova de critérios **não** foi lida): https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest
- web.dev, "Service worker lifecycle" (install, waiting, activate, `skipWaiting`, `clients.claim`, verificação de atualização): https://web.dev/articles/service-worker-lifecycle
- web.dev, "Service worker caching and HTTP caching": https://web.dev/articles/service-worker-caching-and-http-caching
- MDN, "Content Security Policy (CSP)" (`default-src`, `'self'`, `'strict-dynamic'`, Report-Only, `<meta>`): https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
- MDN, `worker-src`: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/worker-src
- MDN, `manifest-src`: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/manifest-src
- MDN, `frame-ancestors` (não suportada em `<meta>`; não cai em `default-src`): https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors
- MDN, `script-src` e "Content Security Policy (CSP) implementation" (testar com Report-Only antes de aplicar): https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
- web.dev, "Mitigate cross-site scripting (XSS) with a strict Content Security Policy": https://web.dev/articles/strict-csp
- Vite, guia de recursos, seção "Content Security Policy (CSP)" (`html.cspNonce`, `data:` e `build.assetsInlineLimit`): https://vite.dev/guide/features.html
- Vite PWA, "Prompt for update": https://vite-pwa-org.netlify.app/guide/prompt-for-update.html
- Vite PWA, "generateSW": https://vite-pwa-org.netlify.app/workbox/generate-sw.html
- Vite PWA, "Getting started": https://vite-pwa-org.netlify.app/guide/
- Vite PWA, issue 923 (suporte a Vite 8) e a nota de versão 1.3.0: https://github.com/vite-pwa/vite-plugin-pwa/issues/923
- Registro do npm, `npm view vite-plugin-pwa version peerDependencies` (consulta só de leitura, sem instalar): versão `2.0.0`, `peerDependencies`: `vite ^3.1.0 || … || ^8.0.0`, `workbox-build ^7.4.1`, `workbox-window ^7.4.1`, `@vite-pwa/assets-generator ^1.0.0 || ^2.0.0`; `workbox-window` na `7.4.1`.

**Não consegui confirmar:** (1) os critérios de instalação **atuais** do Chrome (a página do Lighthouse é antiga e não abri a nova); (2) o conselho de `Cache-Control: no-cache` para o `sw.js` na página de implantação do Workbox (só li o ciclo de vida, que diz que o Chrome 68+ ignora o cache HTTP ao checar o script); (3) os pacotes que o modo `injectManifest` exige instalar; (4) se o `vite-plugin-pwa` 2.0.0 injeta o registro por script inline (o plano supõe que não e a conferência do `dist/` na 7b prova); (5) os valores da `Permissions-Policy` (a lista é conservadora e deve ser conferida na implementação).

---

## 13. Estimativa do PRÓPRIO plano

Estimado antes de começar (minutos de máquina, já com +25%): leitura do repositório e do contrato 10; pesquisa nas fontes oficiais 15; redação do plano 20; `prettier`, commit, PR, CI e relatório 12. **Total estimado: ~57 min.** O real vai no relatório (ESTIMADO x REAL).
