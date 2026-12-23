# IA Desktop

App desktop que reúne o Claude Code e o Codex em uma única interface, usando os CLIs oficiais já instalados e autenticados pelo usuário.

O app não faz login, não lê e não guarda credenciais. Ele inicia os CLIs como processos locais e conversa com eles por JSON.

## Baixar e testar

1. Abra a página de [versões](https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases) e baixe o arquivo `portatil`, que roda sem instalar, ou o `instalador`. Não é preciso ter conta no GitHub.
2. Abra o programa. Ele não é assinado, então o Windows pode mostrar um aviso: **Mais informações → Executar assim mesmo**.

O build mais recente, ainda sem versão publicada, fica nos [builds aprovados da `main`](https://github.com/Xx-JadirJr-xX/Frontend-CLI/actions/workflows/build.yml?query=branch%3Amain+is%3Asuccess), em **Artifacts**. Esse download exige login.

O app usa o Claude Code e o Codex já instalados e com login feito no terminal. É preciso ter pelo menos um deles. Não é um produto da Anthropic nem da OpenAI.

## O que faz

- **Conversas** com o Claude Code e o Codex, com respostas em tempo real, perguntas em formulário e aprovação de comandos e arquivos.
- **Histórico** dos dois CLIs por projeto, incluindo as conversas iniciadas no terminal, que podem continuar no app.
- **Painel do projeto** com alterações, comentários por linha, arquivos, terminal e uso de tokens.
- **Trabalho em paralelo**: cada conversa pode ter sua própria cópia do projeto (um worktree do Git), com commit e integração pelo app.
- **Git** com árvore de commits, branches, fetch, pull, push, commit de arquivos escolhidos, stash, merge, rebase, cherry-pick e reversão. Conflitos são resolvidos na tela ou por uma IA, e a última operação pode ser desfeita. O que mexe nos arquivos é recusado enquanto uma IA trabalha no repositório.
- **Passagem entre IAs**: uma revisa ou continua o trabalho da outra.

### Limites conhecidos

- No Codex, perguntas com opções só acontecem no modo Planejar.
- O custo é uma estimativa do Claude. O Codex não informa esse valor.
- O histórico não é compartilhado entre as IAs. Ao passar uma tarefa, o app envia os pedidos, a última resposta e a lista de arquivos.

## Desenvolvimento

Requisitos: Windows 10 ou 11, Node 24 e pelo menos um dos CLIs instalado.

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências |
| `npm run dev` | Abre o app com recarga automática |
| `npm run check` | Roda tipos, testes e build em paralelo |
| `npm run dist` | Gera o instalador e a versão portátil em `release` |
| `npm run e2e` | Abre o app compilado e testa a interface com CLIs simulados |
| `npm run test:live` | Testa com os CLIs reais nos modelos mais baratos. Consome tokens |

## Estrutura

- `src/shared`: tipos e contrato entre a interface e o núcleo
- `src/main`: núcleo em Node (CLIs, sessões, Git, terminais e banco de dados)
- `src/preload`: ponte restrita entre os dois
- `src/renderer`: interface em React, sem acesso ao Node
