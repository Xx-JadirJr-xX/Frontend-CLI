# Guia para quem altera este projeto

Dev Workstation: um programa que traz e abre ferramentas, cada uma um aplicativo separado, em Electron, TypeScript e React. Leia [docs/arquitetura.md](docs/arquitetura.md) antes de mudar a estrutura e [docs/nova-ferramenta.md](docs/nova-ferramenta.md) antes de mexer em uma ferramenta.

Para levar o projeto para o GitHub corporativo, siga [docs/transferencia.md](docs/transferencia.md), a partir da primeira etapa não concluída.

## Regras

- Tudo que é de uma ferramenta fica em `tools/<ferramenta>`: código, testes, roteiros, ícone, documentação e bibliotecas próprias. Uma nunca importa outra.
- `platform` é de todas. Uma mudança ali afeta as oito: faça pequena, compatível e com teste, e rode `npm run check` inteiro.
- `renderer` e `main` só se encontram em `shared`. `tests/architecture.test.ts` confere estas regras.
- O programa nunca faz login e nunca lê, guarda ou mostra credenciais.
- Tudo o que vem da página é validado com zod no processo principal.
- Nada que o usuário escreveu se perde em silêncio. Nenhum arquivo dele é gravado por cima sem ele pedir.
- A interface é em português do Brasil. O código e os comentários são em inglês.
- Comentários explicam o porquê, não o que o código já diz.

## Antes de entregar

- `npm run check -- <ferramenta>` e depois `npm run e2e -- <ferramenta>`, que usa o build do primeiro.
- Testes com os CLIs reais usam as contas do usuário. Só quando o que mudou for a conversa com as IAs, e sempre nos modelos mais baratos: `gpt-6-luna` em `low` no Codex e `haiku` no Claude.
- Um defeito corrigido ganha um teste.
- Mudou um recurso, um atalho ou um limite? Atualize o README da ferramenta.
