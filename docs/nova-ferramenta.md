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
- **`src/renderer`** é a página. A tela começa por `ToolFrame`, que traz a barra de título, a paleta e os atalhos.

Do lado da página, use o que é comum: `attempt` e `tell` para avisos, `reportUnsaved` para arquivos não salvos, `useActivity` para dizer à workstation o que está acontecendo, `useSettings` e as cores de `platform/renderer/styles/base.css`.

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

## Conferir

```
npm run check -- minha-ferramenta
npm run e2e -- minha-ferramenta
npm run pack -- minha-ferramenta
```

O último cria o pacote em `release/tools`, o mesmo arquivo que o usuário vai baixar.

## Publicar

1. Suba a versão no `package.json` da ferramenta e integre na `main`.
2. No GitHub, em **Actions → Publicar ferramenta**, informe o nome da pasta.

O pacote é criado, testado e incluído no catálogo. As workstations passam a oferecê-lo sem precisar de atualização.

## Pronta de verdade

- Testes unitários em `tests` e pelo menos um roteiro em `e2e`
- README com recursos, atalhos e limites
- `npm run check` e `npm run e2e` passando
- O tamanho do pacote anotado no README
