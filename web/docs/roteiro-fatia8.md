# Roteiro de testes no navegador (fatia 8b)

Este roteiro é para **ver e testar o app de verdade num navegador**. Ele não é automático: uma pessoa executa os passos e anota o resultado. Tudo usa dados **fictícios** do ambiente de teste (`npm run ver-o-app`, ver [`COMO-VER-O-APP.md`](../COMO-VER-O-APP.md)).

**Antes de começar**

1. Dentro de `web/`, rode `npm run ver-o-app -- --tentativas=45` (cria o aluno de teste e 45 tentativas finalizadas para o histórico). Anote o endereço, o e-mail e a senha que aparecerem.
2. Abra o navegador no endereço (normalmente `http://localhost:4173/`).
3. Ao terminar, rode `npm run ver-o-app:parar`.

**Quem testou, onde e quando** (preencha uma vez por rodada)

- Aparelho: ______________________________
- Navegador: ______________________________
- Versão do navegador (no Chrome: menu ⋮ → Ajuda → Sobre o Google Chrome): ______________________________
- Sistema: ______________________________
- Data: ____ / ____ / ________
- Quem testou: ______________________________

**Itens que só uma pessoa consegue rodar (a ferramenta automática da 8b não pôde), e como, em palavras simples**

- **12, 13 e 15 (sem conexão):** no Chrome aperte F12, abra a aba **Rede** (Network) e troque "Sem limitação" por **Offline**. Faça o que o item pede (responder, fechar a aba, sair) e depois volte para "Sem limitação". Não desligue o Wi-Fi nem o Docker.
- **25 (360 px) e 26 (zoom 200%):** F12 e o ícone de celular (modo dispositivo, Ctrl+Shift+M); escolha "Responsivo" e digite **360** na largura. Para o zoom: Ctrl e a tecla "+" até chegar em 200% (ou menu ⋮ → Zoom).
- **21 e 22 (atualização com duas abas):** o passo a passo está nos próprios itens (trocar um texto, refazer o build, recarregar). Lembre de desfazer a troca de texto depois (`git checkout -- web/src/textos.ts`).
- Também só à mão: 27 (leitor de tela), 28 (impressão), 29 (Android), 30 (iPhone), o Lighthouse e a instalação do app (item 20).

Em cada item, marque **Passou**, **Falhou** ou escreva uma **Observação** (o que viu, em que passo, uma captura de tela se puder). Itens com "(opcional)" podem ficar de fora.

---

## A. Conta e sessão

### 1. Cadastro

- **Passos:** abra o app; vá em "Cadastrar"; preencha nome, e-mail (use um inventado, terminando em `@exemplo.invalid`), data de nascimento, uma senha e aceite os termos; envie.
- **Esperado:** a conta é criada e o app leva ao login ou ao painel, sem erro. Dados inválidos mostram mensagens claras em português, ao lado do campo.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 2. Login

- **Passos:** saia (se estiver dentro); entre com o e-mail e a senha do aluno de teste.
- **Esperado:** aparece o painel com "Olá, <nome>" e a lista de provas. Senha errada mostra uma mensagem genérica (sem dizer se o e-mail existe).
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 3. Logout

- **Passos:** no painel, clique em "Sair".
- **Esperado:** volta para a tela de login. Recarregar a página não entra sozinho.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

## B. Provas

### 4. Lista de provas

- **Passos:** entre; olhe a lista.
- **Esperado:** aparecem as provas do ambiente (pequena, curta e grande) com número de questões e duração. "Carregar mais" só aparece se houver mais páginas.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 5. Iniciar uma prova

- **Passos:** na prova pequena (5 questões), clique em "Iniciar".
- **Esperado:** abre a primeira questão, com o contador de tempo. Iniciar de novo a mesma prova (em outra aba) oferece "Retomar" em vez de criar outra.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 6. Responder e trocar de questão

- **Passos:** escolha uma alternativa; troque para a próxima e para a anterior; volte e mude uma resposta.
- **Esperado:** a resposta fica marcada; aparece "Enviando…" e depois "Resposta salva"; ao trocar de questão o foco vai para o título da questão; nunca aparece "certa" ou "errada" durante a prova.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 7. Mapa de questões

- **Passos:** abra o mapa; vá direto a uma questão pelo mapa; marque uma questão "para revisar".
- **Esperado:** o mapa mostra o estado de cada questão em texto e símbolo (respondida, em branco, para revisar); o botão leva à questão certa.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 8. Relógio e anúncios

- **Passos:** acompanhe o contador por 2 minutos.
- **Esperado:** o contador desce de forma contínua; o leitor de tela (se ligado) não fala a cada segundo, só em marcos (por exemplo, faltando 10 minutos e 1 minuto).
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 9. Finalizar com confirmação

- **Passos:** responda algumas questões; na última, clique em "Finalizar prova".
- **Esperado:** aparece a confirmação com quantas questões foram respondidas e quantas ficaram em branco; confirmar leva à tela final com a nota e a contagem; cancelar volta à prova.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 10. Finalizar com respostas em branco

- **Passos:** inicie outra prova, não responda nada e finalize.
- **Esperado:** a confirmação avisa que tudo está em branco; a nota final é 0 e as contagens batem.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 11. Fim do tempo (prova de 1 minuto)

- **Passos:** inicie a prova **curta** (1 minuto); responda uma questão e espere o contador chegar a 0:00.
- **Esperado:** a tela trava a entrada, confere com o servidor e mostra a tela final ("O tempo acabou"); respostas enviadas até o prazo contam.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

## C. Conexão e continuidade

### 12. Sem conexão no meio da prova

- **Passos:** com a prova aberta, abra as ferramentas do navegador (F12), aba "Rede" e escolha "Offline" (ou desligue a conexão); responda duas questões; volte a conexão.
- **Esperado:** aparece uma faixa discreta: "Você está sem conexão. Continue respondendo; enviaremos suas respostas quando a conexão voltar." (**sem** prometer onde as respostas ficam guardadas). A prova continua usável. Ao voltar a conexão a faixa some e as respostas são enviadas ("Resposta salva").
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 13. Fechar a aba e reabrir (respostas pendentes)

- **Passos:** fique offline, responda uma questão, **feche a aba**, volte a conexão e reabra o app e a mesma prova.
- **Esperado:** a resposta feita offline reaparece e é enviada; nenhuma resposta se perde. (Se o disco do navegador estiver indisponível, o app avisa.)
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 14. Duas abas na mesma prova

- **Passos:** com a prova aberta numa aba, abra o app noutra aba e vá à mesma prova.
- **Esperado:** a segunda aba só informa que a prova está aberta em outra e não lê nem envia nada; ao fechar a primeira, a segunda assume sozinha.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 15. Logout com respostas pendentes

- **Passos:** fique offline, responda uma questão e clique em "Sair".
- **Esperado:** o app **pergunta** antes de sair ("Você tem 1 resposta ainda não enviada…"), com "Voltar" e "Sair e perder as respostas".
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

## D. Resultado e histórico

### 16. Tela do resultado

- **Passos:** depois de finalizar uma prova, clique em "Ver resultado".
- **Esperado:** resumo (nota, total, acertos, erros, em branco); uma questão por tela com gabarito e explicação (as marcas de negrito, itálico etc. aparecem formatadas, nunca como texto de código); filtro "Só as que errei ou deixei em branco"; mapa com o estado de cada questão em texto e símbolo (não só cor).
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 17. Histórico e "Carregar mais"

- **Passos:** abra "Histórico" (com as 45 tentativas criadas); clique em "Carregar mais" até acabar.
- **Esperado:** a primeira página tem 20; depois 40; depois 45 (e o botão some); "Mostrando X de 45"; cada item tem status em texto e símbolo; em andamento mostra "Retomar" (sem nota), encerrada mostra "Nota: X de Y" e "Ver resultado".
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 18. Botão Voltar depois do logout

- **Passos:** abra o resultado ou o histórico; saia; use o botão **Voltar** do navegador.
- **Esperado:** nenhum dado sensível reaparece (nem resultado, nem gabarito, nem histórico); o app mostra o login.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

## E. App instalável e atualização

### 19. Service worker registrado

- **Passos:** F12, aba "Aplicativo" (Application), "Service Workers".
- **Esperado:** `sw.js` registrado e ativo (só em `localhost` ou `https`). Em "Cache Storage" só há arquivos do próprio app (HTML, JS, CSS, ícones): **nenhuma** resposta da API, **nenhuma** imagem de questão.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 20. Instalar o app

- **Passos:** no Chrome do computador, procure o botão de instalar na barra de endereço (ou o menu "Instalar Simulados ETEC"); instale; abra pelo ícone.
- **Esperado:** abre em janela própria, com nome "Simulados" e o ícone (provisório, um ✓ sobre azul-marinho). Em Android, o ícone "maskable" é recortado sem cortar o ✓.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 21. Atualização com duas abas

- **Preparação (gerar uma segunda versão do app):** com o ambiente no ar e o app aberto, em **duas abas** no painel:

1. Troque um texto visível sem importância em `web/src/textos.ts` (por exemplo, o rodapé).
2. Dentro de `web/`, no PowerShell: `$env:VITE_API_BASE_URL='http://localhost:8099'; npm run build -- --outDir .ver-o-app/dist --emptyOutDir` (use a porta da API que você escolheu).
3. Recarregue uma aba e espere uns segundos (o navegador procura versão nova ao navegar, e o app a cada hora e ao voltar o foco para a aba).

- **Esperado:** aparece "Há uma nova versão do Simulados ETEC." com "Atualizar agora" e "Depois". "Depois" esconde o aviso. "Atualizar agora" recarrega **uma vez** e o texto novo aparece. Nenhuma aba muda de versão sozinha.
- **Depois:** desfaça a troca (`git checkout web/src/textos.ts`) e rode o build de novo.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 22. O aviso nunca aparece na prova

- **Passos:** com uma versão nova disponível (item 21), entre numa prova em uma aba e deixe o painel aberto em outra; espere o aviso aparecer no painel e clique em "Atualizar agora" **com a prova aberta na outra aba**. Repita deixando uma resposta pendente (offline).
- **Esperado:** o aviso **não** aparece na tela da prova nem na tela final; no painel, com uma prova aberta em outra aba ou com respostas pendentes, o aviso não aparece ou, se já estava, o clique **não atualiza** e diz que agora não é possível. A prova nunca recarrega sozinha.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 23. Console sem violação de segurança

- **Passos:** F12, aba "Console"; use o app inteiro (cadastro, prova, resultado, histórico).
- **Esperado:** nenhuma mensagem "Refused to…" nem "Content Security Policy"; nenhum erro vermelho inesperado.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

## F. Acessibilidade e telas pequenas

### 24. Só com o teclado

- **Passos:** sem usar o mouse, use Tab, Shift+Tab, Enter, Espaço e as setas para entrar, iniciar uma prova, responder, trocar de questão, abrir o mapa e finalizar.
- **Esperado:** a ordem do foco é lógica; o foco sempre aparece visível; tudo é alcançável; o link "Pular para o conteúdo" funciona; não há armadilha de foco.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 25. 360 px de largura, prova de 50 questões

- **Passos:** nas ferramentas do navegador, ative o modo celular com largura **360 px**; inicie a prova **grande** (50 questões); percorra, use o mapa, responda e finalize; abra uma questão com enunciado longo (a de número 25).
- **Esperado:** nada corta nem sai da tela na horizontal; o mapa com 50 itens é navegável (rolagem e alvos de toque de pelo menos 44 px); o enunciado longo quebra linha; as marcas (negrito, sobrescrito, subscrito, quebra de linha) aparecem formatadas.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 26. Zoom de 200%

- **Passos:** aumente o zoom do navegador para 200% e use o painel, a prova e o resultado.
- **Esperado:** o conteúdo continua legível e usável (sem sobreposição, sem barra de rolagem horizontal obrigatória).
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 27. Leitor de tela (NVDA no computador, ou o leitor do Android)

- **O que verificar, no mínimo:**

- ao abrir uma tela, o título principal é lido (o foco vai para ele);
- ao trocar de questão, o título da questão é lido;
- o contador **não** fala a cada segundo, só em marcos;
- o estado de cada questão no mapa e no resultado é dito em palavras (por exemplo, "Questão 2, errada");
- a faixa de "sem conexão" e o aviso de nova versão são lidos uma vez, sem interromper;
- os botões e links têm nomes claros (por exemplo, "Ver resultado: <título da prova>").
  **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 28. Impressão do resultado (opcional)

- **Passos:** na tela do resultado, use "Imprimir" do navegador (visualização).
- **Esperado:** a página imprime legível (sem cortes grosseiros). Não é requisito de produto; anote o que ver.
- **Registro:** ( ) Passou ( ) Falhou ( ) Não testei. Observação: ______________________

## G. Aparelhos

### 29. Android com `adb reverse`

- **Passos (uma vez):** no celular, ligue as opções de desenvolvedor e a **depuração USB**; conecte o cabo; no computador rode `adb devices` (o aparelho deve aparecer como "device"). Com o ambiente no ar, rode `adb reverse tcp:4173 tcp:4173` e `adb reverse tcp:8099 tcp:8099` (use as suas portas). No Chrome do celular abra `http://localhost:4173`. Para ver o console do celular, no computador abra `chrome://inspect`.
- **Por que assim:** o celular passa a enxergar o `localhost` do computador; por isso o app, a API e o CORS funcionam como no computador, e o navegador aceita registrar o service worker e instalar (só permite em `localhost` ou `https`).
- **Esperado:** os itens 2 a 6, 12, 19 e 20 funcionam no celular; toques e rolagem confortáveis; teclado do celular não esconde os botões.
- **Registro:** ( ) Passou ( ) Falhou. Aparelho: ____________ Observação: ______________________

### 30. iPhone (só antes do beta)

- **Observação:** a instalação ("Adicionar à Tela de Início") e o armazenamento do Safari têm regras próprias (limites e limpeza de dados mais agressivos), e o iPhone não consegue usar `adb reverse`. Só vale testar antes do beta, com um **túnel `https` temporário**, banco descartável, dados fictícios, credenciais aleatórias e a origem do túnel liberada só para o teste (Q15); derrubar tudo depois. **Nunca** com dados reais de menores antes do Módulo 17.
- **Esperado:** os itens 2 a 6, 12, 13 e 20 funcionam; anote tudo o que for diferente do Chrome.
- **Registro:** ( ) Passou ( ) Falhou ( ) Não testei. Aparelho: ____________ Observação: ______________________

---

## H. Itens acrescentados na fatia 9a (o que o roteiro ainda não cobria)

### 31. Contraste e visual (acabamento da 9a)

- **Passos:** com o aluno de teste, olhe o cabeçalho, a lista de provas, a prova, o resultado e o histórico. Passe o mouse e use o Tab em botões e links.
- **Esperado:** o link "Histórico" do cabeçalho é claro sobre o fundo escuro (legível sem esforço); links têm cor e sublinhado; "Ver resultado" e "Retomar" têm cor legível; botões têm borda visível; um botão desabilitado parece desabilitado (mas continua legível); o anel de foco (3 px) aparece em tudo que o Tab alcança, inclusive amarelo sobre o cabeçalho escuro. Estados (certa, errada, em branco, em andamento, expirada) seguem em texto e símbolo.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 32. Foco ao abrir cada tela

- **Passos:** navegue clicando (não recarregue a página): painel → prova → "Voltar para as provas" → histórico → resultado. Depois de cada abertura, aperte **Tab uma vez** e veja onde o foco vai.
- **Esperado:** ao abrir uma tela o foco vai ao título dela (o contorno aparece no título se você usa o teclado); o próximo Tab vai ao primeiro item da tela, nunca a uma "caixa" sem nome. Ao abrir a prova, o foco vai ao título "Prova"; ao trocar de questão, ao título da questão, **abaixo** da barra fixa (nunca escondido atrás dela, mesmo com a página rolada).
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 33. "Pular para o conteúdo" sem mexer na URL

- **Passos:** abra o app, aperte Tab uma vez (o link de pular aparece) e Enter. Olhe a barra de endereço.
- **Esperado:** o foco vai ao conteúdo; o endereço **não** ganha `#conteudo`; o botão Voltar do navegador sai da página como de costume.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 34. Erro 5xx e 429 da API

- **Como provocar sem mexer na rede da máquina:** com o ambiente no ar, pare **só o processo da API**: no PowerShell rode `Stop-Process -Id (Get-NetTCPConnection -LocalPort 8099 -State Listen).OwningProcess` (troque 8099 se você escolheu outra porta da API; no Windows o dono da porta é o processo certo, o do `estado.json` pode ser só o lançador). Não desligue Wi-Fi, Docker nem o banco. Para voltar ao normal, rode `npm run ver-o-app:parar` e suba de novo.
- **Passos:** com a API parada, tente entrar, abrir a lista e responder uma questão numa prova já aberta.
- **Esperado:** mensagens em português, sem número de erro técnico nem texto do servidor; "tentar de novo" onde existir; na prova a resposta fica pendente e a prova não trava; ao subir de novo, o que estava pendente é enviado. (O 429 de excesso de tentativas de login: erre a senha várias vezes seguidas com o aluno de teste e veja a mensagem de espera; ela deve dizer em quanto tempo tentar de novo.)
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 35. Sessão expirando no meio da prova

- **Passos:** com a prova aberta e uma resposta dada, espere o fim do prazo do refresh (24 h; na prática, este item é raro no teste e pode ficar para quando houver um ambiente com prazo curto) ou, no mesmo navegador, faça logout em **outra aba** e volte à aba da prova.
- **Esperado:** nada se perde em silêncio: o app leva ao login dizendo que a sessão acabou, e as respostas pendentes continuam guardadas (a perda de sessão por expiração nunca apaga a fila); ao entrar com a mesma conta, a prova pode ser retomada.
- **Registro:** ( ) Passou ( ) Falhou ( ) Não testei. Observação: ______________________

### 36. Relógio do computador errado

- **Passos:** mude o relógio do Windows em uns 10 minutos (para frente ou para trás) com a prova de 1 minuto ou a de 30 minutos aberta; volte o relógio depois.
- **Esperado:** o contador continua certo (o servidor decide o tempo, o cliente só exibe) e o fim do tempo só finaliza depois de conferir com o servidor.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 37. Nomes longos e acentos

- **Passos:** cadastre uma conta com um nome longo (umas 90 letras) e acentos ("José da Conceição Álvares Ñandú"); abra o painel e o histórico.
- **Esperado:** o nome quebra linha sem sair da tela; os acentos aparecem certos.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 38. Imagens de questão (quando houver)

- **Situação:** a semente fictícia não tem imagem; este item só vale quando houver questão com imagem.
- **Esperado:** a imagem carrega por `https`, nunca bloqueia a questão, tem texto alternativo (nunca vazio; o texto alternativo definitivo é bloqueio do beta), não estoura a largura em 360 px e a prova segue se a imagem falhar.
- **Registro:** ( ) Passou ( ) Falhou ( ) Não testei. Observação: ______________________

### 39. Rede lenta

- **Passos:** no Chrome, F12 → aba Rede (Network) → "Limitação" → "3G rápido" (ou "Lenta 3G"). Entre, abra a lista, inicie a prova e responda.
- **Esperado:** mensagens de carregamento aparecem; a tela não pisca vazia; clicar duas vezes em "Iniciar" não cria duas tentativas; as respostas são salvas.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

### 40. Várias contas no mesmo navegador

- **Passos:** entre com o aluno de teste, responda uma questão sem finalizar, saia ("Sair e perder" se perguntar), entre com **outra conta** (cadastre uma) e confira o painel e o histórico; depois volte à primeira.
- **Esperado:** nada de uma conta aparece na outra (histórico, resultado, fila); a prova de uma conta não é aberta pela outra.
- **Registro:** ( ) Passou ( ) Falhou. Observação: ______________________

---

## O que NÃO está pronto para alunos reais

Passar neste roteiro **não** libera o app para alunos. Continuam pendentes:

- **Texto alternativo das imagens de questão:** o contrato ainda não tem; hoje a imagem leva um rótulo genérico e um aviso. É bloqueio do beta.
- **LGPD e dados de menores:** a decisão jurídica (consentimento, exclusão de conta, o que se registra) ainda não foi tomada.
- **Deploy e HTTPS:** não existe servidor de produção; o app só roda em ambiente de teste local. HTTPS, HSTS, o host que serve o app e a origem das imagens e da API em produção são do Módulo 17.
- **Arte dos ícones:** os ícones atuais são provisórios.
- Também: recuperação de senha, exclusão de conta e verificação de e-mail ficaram fora desta fase.
