# Criar uma ferramenta

## Começar

1. Inclua o nome e o resumo em `platform/shared/tools.ts`.
2. Rode `npm run new-tool -- minha-ferramenta`. Ele cria a pasta com tudo o que ela precisa para abrir.
3. `npm run dev -- minha-ferramenta` abre a ferramenta e acompanha as mudanças.

O nome da pasta também é o da pasta de dados no computador do usuário. Depois de publicada, ele não pode mudar.

## As peças

- **`src/main/index.ts`** chama `runApp`, que cuida da janela, dos dados e da saída. Opções: `agents: createAgents` para usar as IAs, `background: true` para atalho e bandeja, `webview: true` para mostrar outros sites.
- **`src/main/start.ts`** monta os serviços da ferramenta. Recebe o `AppHost`, com as configurações, as pastas confiáveis, as IAs e a pasta de dados, e devolve como encerrar.
- **`src/shared/ipc.ts`** lista o que a página pode pedir. Os canais começam com o nome da ferramenta. O `preload` e o `global.d.ts` já os usam.
- **`src/renderer`** é a página. A tela começa por `ToolFrame`, que traz a barra de título, a paleta, os atalhos e a trilha de ícones.

Do lado da página, use o que é comum: `attempt` e `tell` para avisos, `reportUnsaved` para arquivos não salvos, `useActivity` para dizer à workstation o que está acontecendo, `useSettings` e os estilos descritos abaixo.

## A aparência

As oito janelas têm de parecer um programa só. O que é comum está em `platform/renderer/styles`, e o CSS da ferramenta fica só com o que é dela.

- **Trilha de ícones**: os lugares da ferramenta entram em `places`, no `ToolFrame`. O que vale para o programa todo, como Ambiente e Configurações, vai no fim, com `atEnd`.
- **Área principal**: um `.shell`, com `data-sidebar` quando há uma lista à esquerda (`.side-list`). Uma tela de texto ou formulário é uma `.page`, com `.page-head` no alto.
- **Pedidos à IA**: `.prompt-box` com o texto e, embaixo, `.prompt-row` com os anexos, as escolhas discretas (`.settings`) e o envio.
- **Peças**: `.button` (`data-kind="primary"` no máximo um por tela), `.icon-button`, `.tabs`, `.segments`, `.switch`, `.field`, `.check`, `.notice`, `.blank` para uma tela vazia e `ConfirmDialog` para perguntas.
- **Cores** sempre pelas variáveis de `base.css`, que mudam com o tema. O índigo é só para o foco e o que está selecionado.

## Atender a agentes

Uma ferramenta pode oferecer ações ao Claude Code e ao Codex. A Designer Review é o exemplo:

1. Descreva as ações em `src/main/agent/actions.ts`, com zod, e crie delas um `AgentOffer`. A descrição é o que faz o agente escolher a ação certa.
2. Em `electron.vite.config.ts`, chame `writeOffer(__dirname, offer)`. O `agent.json` vai no pacote.
3. No começo da ferramenta, chame `host.serveAgent({ call, onLeave })`. Valide a entrada, e peça ao usuário permissão para o que tem consequência.

## Bibliotecas

- As comuns a todas estão no `package.json` da raiz.
- Uma que só a sua ferramenta usa entra no `package.json` dela: `npm install nome`, dentro da pasta. Assim ferramentas diferentes não disputam o mesmo arquivo.
- Uma com partes nativas vai também na lista `external`, para ir no pacote como está.
- Pastas com programas de terceiros vão na lista `files`.
- O que só existe em um sistema vai em `only`: `{ "win32": { "external": [...], "files": [...] }, "linux": { ... } }`. A biblioteca entra em `optionalDependencies`, para o `npm` não recusar a instalação no outro. Em `install` vão opções a mais para o `npm ci` naquele sistema.

## Conferir

```
npm run check -- minha-ferramenta
npm run e2e -- minha-ferramenta
npm run pack -- minha-ferramenta
```

O último cria o pacote em `release/tools`, o mesmo arquivo que o usuário vai baixar. Ele serve para o sistema em que foi feito. Os dois são feitos e testados no GitHub.

## Publicar

1. Suba a versão no `package.json` da ferramenta e integre na `main`.
2. No GitHub, em **Actions → Publicar ferramenta**, informe o nome da pasta.

Os pacotes do Windows e do Ubuntu são criados, testados e incluídos no catálogo de cada um. As workstations passam a oferecê-lo sem precisar de atualização.

A workstation é publicada à mão: suba a versão dela, integre na `main` e, na página de versões, anexe os arquivos `Dev-Workstation` que o build da `main` deixou em **Artifacts**, o do Windows e o do Ubuntu. Ela vem depois das ferramentas, para já as encontrar no catálogo.

## Pronta de verdade

- Testes unitários em `tests` e pelo menos um roteiro em `e2e`
- README com recursos, atalhos e limites
- `npm run check` e `npm run e2e` passando
- O tamanho do pacote anotado no README
