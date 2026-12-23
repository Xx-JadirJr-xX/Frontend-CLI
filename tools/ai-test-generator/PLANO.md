# AI Test Generator: plano

Cenários de teste gerados a partir do projeto: do que testar até o teste automatizado que roda.

## Para quem e por quê

Quem precisa cobrir uma funcionalidade e não quer partir do zero. Serve para quem testa à mão, que recebe um roteiro claro, e para quem automatiza, que recebe código no estilo do projeto.

## Primeira versão

1. **Escolher o alvo:** um projeto confiável e, dentro dele, arquivos, as alterações do Git, ou uma descrição da funcionalidade (texto ou arquivo de requisitos).
2. **Gerar cenários:** a IA lê o projeto, sem alterar nada, e devolve cenários com título, tipo (caminho feliz, limite, erro, permissão, concorrência), prioridade, preparação, passos, resultado esperado e o trecho do código ou requisito que o motivou.
3. **Revisar:** tabela para aceitar, editar, recusar, criar à mão e reordenar. Pedir "mais casos de erro" soma, sem repetir os que já existem.
4. **Exportar:** Markdown, CSV e Gherkin.
5. **Automatizar:** transformar os cenários aceitos em testes no estilo do projeto. A ferramenta mostra os arquivos antes de gravar.
6. **Rodar:** o comando de teste do projeto, depois de o usuário confirmar, com o resultado ligado a cada cenário.
7. **Histórico** por projeto, com o que já foi coberto.

## Como fazer

- `ask`, em `@platform/main/ask`, com `cwd` no projeto e permissão `plan`, que só lê. Pedir JSON e validar com zod. Se vier fora do formato, pedir uma correção uma vez.
- `window.app.pickFolder` e `recentFolders` cuidam da escolha e da confiança nas pastas.
- Para descobrir como o projeto testa: `package.json`, `pytest.ini`, `pom.xml`, `*.csproj` e testes que já existem.
- A IA propõe o conteúdo dos arquivos, e a ferramenta grava. Assim nada é escrito sem o usuário ver.

## Cuidados

- Nunca gravar por cima de um arquivo que mudou, nem fora da pasta do projeto, inclusive por links.
- O comando de teste roda código do projeto. Só em pastas confiáveis, com o comando à vista e um botão de parar que encerra também os processos filhos.
- Um cenário que aponta para um arquivo ou linha que não existe tem de ser marcado, não escondido.

## Pronta quando

- Com uma IA simulada, vai do alvo ao teste gravado e rodado em um projeto de exemplo
- Uma resposta fora do formato não quebra a tela nem perde os cenários que já existiam
- As exportações são conferidas em teste, inclusive textos com vírgulas, aspas e quebras de linha
- O Codex real gera cenários para um arquivo pequeno, no modelo mais barato
