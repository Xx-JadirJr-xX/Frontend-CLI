# Arquitetura

O programa é um app Electron. O código tem três partes:

```
src/
  platform/           o que toda ferramenta usa
  tools/ia-desktop/   uma pasta para cada ferramenta
  app/                junta tudo: janela, tela inicial, bandeja
```

## Regras

1. `platform` não conhece nenhuma ferramenta nem o `app`.
2. Uma ferramenta usa a `platform` e a si mesma, nunca outra ferramenta.
3. A página (`renderer`) e o processo principal (`main`) só se encontram em `shared`.

`tests/architecture.test.ts` confere as três a cada build. Se duas ferramentas precisarem da mesma coisa, ela sobe para a `platform`. Isso acontece quando a segunda precisa, não antes.

## Dentro de cada parte

| Pasta | O que roda ali |
|---|---|
| `main` | Node, com acesso ao computador |
| `renderer` | A página em React, isolada e sem acesso ao Node |
| `shared` | Tipos, contratos e funções puras usados pelos dois lados |
| `preload` | Só no `app`: a ponte entre a página e o processo principal |

### `platform`

- `main/cli`, `main/providers`, `main/agents.ts`: encontram os CLIs instalados e conversam com o Claude Code e o Codex pela mesma interface, `AgentProvider`
- `main/settings.ts`: as configurações, em `settings.json`
- `main/ipc.ts`: registra o que a página pode pedir e recusa qualquer outra origem
- `renderer/shell/ToolFrame.tsx`: o que fica em volta de toda ferramenta (barra de título, paleta e atalhos)
- `renderer/navigation.ts`: qual ferramenta está aberta
- `renderer/ui`, `renderer/code`, `renderer/styles`: componentes, código colorido e cores
- `shared/tools.ts`: o catálogo de ferramentas

### `tools/ia-desktop`

- `main/sessions`: as conversas abertas e a trava entre as IAs e o Git
- `main/workspace`: arquivos, busca, Git, cópias de projeto e terminais
- `main/store`: banco SQLite com projetos, uso e organização das conversas
- `renderer`: conversas, painel do projeto, Git, editor e extensões

### `app`

- `main/index.ts`: janela, saída do programa e início das ferramentas
- `main/tools.ts` e `renderer/tools.ts`: as ferramentas ligadas ao programa
- `renderer/home`: a tela inicial

## O caminho de um pedido

1. A página chama `window.app.metodo(...)`.
2. O `preload` leva o pedido pelo canal daquele método. Só existem os canais listados em `shared/ipc.ts`.
3. O processo principal confere a origem, valida os dados com zod e executa.
4. O que acontece depois, como o texto de uma resposta, volta como evento.

## Segurança

- A página não é confiável: ela mostra texto escrito por modelos. Tudo o que ela manda é validado.
- Arquivos só são lidos e gravados em pastas que o usuário marcou como confiáveis, numa janela do sistema que a página não consegue responder.
- A página só alcança os próprios arquivos do programa. O site da prévia só abre endereços da web, sem permissões nem downloads.
- O programa não faz login e não lê credenciais.

## Dados do usuário

Ficam em `%APPDATA%\Dev Workstation`. Quem já usava a versão 0.1.0 continua em `%APPDATA%\IA Desktop`:

| Arquivo | Conteúdo |
|---|---|
| `settings.json` | Configurações e a última ferramenta aberta |
| `ia-desktop.db` | Projetos, uso e organização das conversas |
| `attachments` | Imagens anexadas nos últimos 30 dias |
| `worktrees` | Cópias de projeto para trabalho em paralelo |

As conversas em si pertencem aos CLIs, que as guardam nas próprias pastas.
