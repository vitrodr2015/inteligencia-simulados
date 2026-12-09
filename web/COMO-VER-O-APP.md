# Como ver o app no seu computador

Este guia é para quem quer **abrir o app no navegador e testar**, sem ser desenvolvedor de front. Tudo é **fictício**: o banco, as provas, as perguntas e o aluno de teste são inventados e descartáveis. Nada aqui usa conteúdo, logotipo ou nome da ETEC ou do Centro Paula Souza.

## O que precisa estar instalado

- **Docker Desktop**, ligado e pronto (o ícone da baleia fica parado, sem "iniciando"). Ele roda o banco de dados de teste.
- **Node.js 26** (o mesmo do projeto; está em `web/.nvmrc`).
- **Java 25** no PATH (a API roda com ele).
- As dependências do front instaladas: dentro da pasta `web/`, rode `npm ci` uma vez.
- O **jar da API** gerado. Se faltar, o comando de subir avisa. Para gerar, dentro da pasta `etec/` rode `./mvnw -DskipTests package` (no PowerShell: `mvnw.cmd -DskipTests package`).

## Subir

Dentro da pasta `web/`:

```
npm run ver-o-app
```

Leva de 1 a 3 minutos. No fim aparecem **só quatro coisas**: o endereço do app, o e-mail e a senha do aluno de teste e o comando para parar. Exemplo do formato (os valores mudam a cada subida):

```
O app de teste está no ar.
Abra no navegador: http://localhost:4173/
E-mail do aluno de teste: aluno.xxxxxxxx@exemplo.invalid
Senha do aluno de teste: (uma senha gerada na hora)
Para parar tudo: npm run ver-o-app:parar
```

Abra o endereço, entre com o e-mail e a senha mostrados (ou crie outra conta pelo cadastro) e use o app.

Para o teste do histórico, que precisa de muitas tentativas já feitas, suba assim (cria 45 tentativas finalizadas do aluno de teste):

```
npm run ver-o-app -- --tentativas=45
```

O número vai de 0 a 60.

## O que o ambiente tem

- Uma prova pequena (5 questões, 30 minutos).
- Uma prova **curta** (3 questões, **1 minuto**), para ver o fim do tempo.
- Uma prova **grande** (50 questões, 60 minutos), para testar telas pequenas e o mapa de questões.
- Um aluno de teste (e você pode cadastrar mais pelo app).

## Parar

Quando terminar (ou antes de subir de novo):

```
npm run ver-o-app:parar
```

Ele desliga a API e o app, apaga o banco de teste (contêiner e volume) e confere que não sobrou processo nem porta presa. Pode rodar quantas vezes quiser: se não há nada rodando, ele só avisa.

## Se algo der errado

- **"O Docker não está respondendo":** abra o Docker Desktop e espere ficar pronto.
- **"A porta 8099 (ou 4173) já está em uso":** algo no seu computador usa essa porta. Feche, ou escolha outra: `npm run ver-o-app -- --porta-api=8100 --porta-app=4180`.
- **"O jar da API não existe":** gere como explicado acima.
- **"Já existe um ambiente de teste":** rode `npm run ver-o-app:parar` e suba de novo.
- **A subida falhou no meio:** o próprio comando desliga o que já tinha subido. Se ele disser que sobrou algo, rode `npm run ver-o-app:parar`.
- Os registros ficam em `web/.ver-o-app/` (apagados no "parar"). Esta pasta não vai para o repositório.

## Ver no celular

- **Android, pelo cabo (recomendado):** ligue a depuração USB no celular, conecte, e no computador rode `adb reverse tcp:4173 tcp:4173` e `adb reverse tcp:8099 tcp:8099`. No Chrome do celular abra `http://localhost:4173`. O celular passa a "enxergar" o `localhost` do computador, então o app, a API e o CORS funcionam exatamente como no computador, e o service worker e a instalação também (o navegador só os permite em `localhost` ou `https`). Os passos completos estão no roteiro, em `web/docs/roteiro-fatia8.md`.
- **Celular pelo Wi-Fi (não é suportado por este script, de propósito):** o app seria aberto por um endereço como `http://192.168.0.10:4173`. Isso exigiria (1) que a API aceitasse essa origem no CORS (existe uma variável para isso, mas ela só é usada com a origem do app) e (2) que o app fosse construído apontando para um endereço `http://` que não é `localhost`, o que a política de segurança do app (CSP) recusa de propósito (só aceita `http` para `localhost`). Além disso, sem `https` o navegador do celular **não registra o service worker** nem deixa instalar o app. Se for importante testar assim, é uma decisão à parte (ver as dúvidas do relatório da fatia 8a).
- **iPhone:** a instalação e o armazenamento do Safari têm regras próprias. Só vale testar antes do beta, com um túnel `https` temporário e dados fictícios (Q15). Ver o roteiro.

## O que é fictício, e o que NÃO é liberação

- O banco é descartável e some no "parar". As senhas são geradas na hora, ficam só na memória e **nunca** são gravadas em arquivo nem mostradas (exceto o par do aluno de teste, que é inventado).
- Nenhum dado de pessoa real. Nenhum conteúdo de prova real.
- **Ver o app rodando aqui NÃO significa que ele está pronto para alunos reais.** Faltam o texto alternativo das imagens, a decisão de LGPD para menores, o deploy com HTTPS e a arte definitiva dos ícones (os de hoje são provisórios).
