# Plano da fatia 9a: acabamento e acessibilidade (D290)

Origem: defeitos achados na execução do roteiro no Chrome real (fatia 8b). Escopo: estilo, foco e documentação. A lógica do app não muda.

| Etapa | O que                                                                                                                                       | Pronto quando                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1     | Tokens de design (`src/estilos/tokens.css`) e estilo base (`base.css`), importados uma vez em `main.tsx`; cores dos `*.module.css` migradas | Nenhuma cor literal fora dos tokens (guarda)           |
| 2     | Contraste por teste: função pura WCAG, tabela de pares, todo token de cor em ao menos um par                                                | Todos os pares >= 4,5:1 (texto) ou 3:1 (foco e bordas) |
| 3     | Barra fixa: `scroll-padding-top` e `scroll-margin-top` por `--altura-barra`                                                                 | Título focado fica abaixo da barra                     |
| 4     | Foco central ao abrir a tela (`useFocoNoTitulo`) e "Pular" sem `#conteudo`                                                                  | Testes de foco por rota, sem roubar campo em uso       |
| 5     | Roteiro (itens 31 a 40, versão do navegador, passos à mão) e documentos                                                                     | Roteiro e contrato atualizados                         |
| 6     | Verificação no Chrome real (medidas e capturas)                                                                                             | Medidas antes x depois no relatório                    |

Fora desta fatia: identidade visual definitiva, tema escuro, execução manual dos itens offline, 360 px, zoom e aparelhos.
