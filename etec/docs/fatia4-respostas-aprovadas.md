# Fatia 4 (tela da prova): respostas aprovadas ao plano

Respostas do responsável às perguntas Q1 a Q20 do plano da fatia 4 (`plano-fatia4-tela-da-prova.md`, escrito fora do repositório). **Valem como decisão aprovada.** Estão também no Project. As decisões numeradas (D...) que cada sub-fatia implementa ficam no contrato (`contrato-api-fase1.md`).

Texto fiel ao que foi aprovado:

- **Q1** divisão em 4a (conversor e componentes), 4b (carregar e responder), 4c (cronômetro e fim do tempo), 4d (finalizar e verificação real), com parada em cada uma.
- **Q2** `white-space: pre-line` nos textos (conferir no contrato se o servidor aceita `\n` e dizer).
- **Q3** tag malformada vira texto literal só no pedaço ruim, nunca lança erro nem esconde a questão.
- **Q4** texto alternativo das imagens é bloqueio do beta; abrir decisão de contrato (campo opcional `textoAlternativo`) numa tarefa de backend ANTES de qualquer prova com imagem real; na fatia 4 só `role="img"` com rótulo genérico e aviso, NUNCA `alt=""`.
- **Q5** não duplicar a lista de hosts no cliente (https, sem credenciais, e a CSP `img-src` da fatia 7).
- **Q6** imagem que falha: a questão continua respondível, aviso e "Tentar de novo" (até 3 vezes).
- **Q7** cronômetro APROVADO COM CORREÇÃO (vai na 4c): o plano usava o instante de CHEGADA da resposta e, com latência e `Date` truncado em 1 s, as duas estimativas podem mostrar MAIS tempo do que o servidor concede. Usar o instante de ENVIO do pedido (capturado antes de enviar): estimativa B = `t_envio + tempoRestanteSegundos*1000`; estimativa A usa o limite superior do relógio do servidor (deslocamento = `(Date + 1000 ms) - t_envio`); fica a MENOR das duas. Teste de propriedade com servidor simulado (latência aleatória, `Date` truncado) exigindo restante exibido <= restante real. O erro aceito é alguns segundos A MENOS para o aluno, nunca a mais.
- **Q8** marcos anunciados: 10 min, 5 min, 1 min, 30 s e o fim, região `polite`, nada por segundo, botão "Ouvir o tempo restante".
- **Q9** sem rede no 0:00: repetir o `finalizar` com espera crescente (teto 15 s) com "as respostas já enviadas valem". NOVA REGRA da 4c: a finalização automática no 0:00 NUNCA no escuro (finalizar é irreversível e um relógio errado encerraria a prova antes da hora): antes de finalizar sozinho, confirmar com `GET /tentativas/{id}` (limite de cerca de 2 s); se o servidor ainda mostrar mais de cerca de 5 s restantes, ressincronizar e continuar contando; se a rede falhar, finalizar depois do 0:00 local (o relógio já é conservador).
- **Q10** NÃO enviar `tempoGastoMs` agora (omitir se o contrato o deixar opcional; se for obrigatório, avisar sem inventar valor): é dado de comportamento de possíveis menores com a decisão de LGPD (D24) pendente.
- **Q11** salvar ao escolher (sem botão Salvar), "Deixar em branco" explícito, estado salva/enviando/erro em texto.
- **Q12** "marcar para revisar" em memória na 4 e em IndexedDB na 5 (migração v2 com a fila).
- **Q13** uma aba por prova fica na 5; na 4 só o corte de envios na troca de conta (D245).
- **Q14** sem atalhos de teclado próprios.
- **Q15** confirmação de finalizar em linha (não modal).
- **Q16** depois de finalizar mostrar "Prova enviada" com nota e total e link para a lista (gabarito e revisão na fatia 6).
- **Q17** rodada real com espera de ~65 s aceita, fora do CI.
- **Q18** semente: prova curta (1 min, 3 questões) no `e2e/seed.ts`; imagem de teste na fatia 8.
- **Q19** `beforeunload` só com resposta pendente.
- **Q20** não virtualizar o mapa, medir.

## Observações da 4a

- Q2: o servidor ACEITA `\n` nos textos (o validador `MarcacaoMinima` só restringe `<`, `>` e `&`; a D90 normaliza quebras de linha apenas no hash). `white-space: pre-line` é, portanto, coerente.
- Q10: `tempoGastoMs` é opcional no PUT de resposta (D200: omitido ou nulo mantém o salvo); a 4b o omite.
- Etapa 0 da 4a: "Retomar" (409 `TENTATIVA_EM_ANDAMENTO`) passou de botão a link do `react-router`.
