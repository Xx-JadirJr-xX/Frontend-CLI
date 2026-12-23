# Guia para quem altera este projeto

Dev Workstation: várias ferramentas em um programa, em Electron, TypeScript e React. Leia [docs/arquitetura.md](docs/arquitetura.md) antes de mudar a estrutura e [docs/nova-ferramenta.md](docs/nova-ferramenta.md) antes de criar uma ferramenta.

## Regras

- `src/platform` não importa ferramentas nem o `app`. Uma ferramenta não importa outra. `renderer` e `main` só se encontram em `shared`. `tests/architecture.test.ts` confere.
- O programa nunca faz login e nunca lê, guarda ou mostra credenciais.
- Tudo o que vem da página é validado com zod no processo principal.
- Nada que o usuário escreveu se perde em silêncio.
- A interface é em português do Brasil. O código e os comentários são em inglês.
- Comentários explicam o porquê, não o que o código já diz.

## Antes de entregar

- `npm run check` e `npm run e2e`. O segundo usa o build em `out`, então rode-o depois do primeiro.
- `npm run test:live` usa as contas reais do usuário. Só quando o que mudou for a conexão com as IAs, e sempre nos modelos mais baratos.
- Um defeito corrigido ganha um teste.
- Mudou um recurso, um atalho ou um limite? Atualize a página dele em `docs`.
