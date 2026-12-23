# Dueto

App desktop que reúne o Claude Code e o Codex em uma única interface, usando os CLIs oficiais já instalados e autenticados pelo usuário.

O app não faz login, não lê e não guarda credenciais. Ele inicia os CLIs como processos locais e conversa com eles por JSON.

## Desenvolvimento

Requisitos: Windows 10 ou 11, Node 24 e pelo menos um dos CLIs instalado.

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências |
| `npm run dev` | Abre o app com recarga automática |
| `npm run check` | Roda tipos, testes e build em paralelo |
| `npm run e2e` | Abre o app compilado e testa a interface com CLIs simulados |
| `npm run test:live` | Testa com os CLIs reais nos modelos mais baratos. Consome tokens |

## Estrutura

- `src/shared`: tipos e contrato entre a interface e o núcleo
- `src/main`: núcleo em Node (localiza e executa os CLIs)
- `src/preload`: ponte restrita entre os dois
- `src/renderer`: interface em React, sem acesso ao Node
