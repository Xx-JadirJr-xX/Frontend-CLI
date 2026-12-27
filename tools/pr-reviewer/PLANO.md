# Plano do Revisor de PR

Nasceu como um programa separado em C# e WPF, o RevisorDePR, e entrou aqui em 27/12/2026.

## Princípios

1. **Só passa com prova.** Falhou, bloqueado e não testado são estados diferentes, e nenhum vira "passou". Quem decide isso é o código, não a IA.
2. **Quem acha não é quem confirma.** Todo achado passa por uma segunda conversa, de preferência na outra IA, que tenta derrubá-lo.
3. **A IA lê, e o programa executa.** Compilar e abrir são tarefas da ferramenta, com comandos que o usuário viu e permitiu.
4. **A PR é dado, não ordem.** Código, descrição, comentários e textos na tela não são instruções.
5. **Nada sai sem clique.** Comentar no GitHub é sempre uma ação do usuário.

## O que mudou ao entrar aqui

| No RevisorDePR | Aqui | Motivo |
|---|---|---|
| Interface em WPF | A mesma aparência das outras ferramentas | Um programa só |
| .NET 8 na máquina do usuário | Nada a instalar | O motorista é compilado com o que vem no Windows |
| A IA abria a pasta do repositório, em somente leitura | A IA só tem ações que leem o repositório | Uma pasta de terceiros pode trazer configurações e programas que o CLI carrega |
| Uso pelo terminal | Não existe | As ferramentas daqui são janelas. O relatório em JSON serve para outros programas |
| Pasta de relatórios configurável | As revisões ficam nos dados da ferramenta, e o relatório é salvo onde o usuário escolher | Igual às outras ferramentas |

A leitura do repositório e a revisão do código ficam em `platform/main/pull`, porque a Designer Review também usa.

## Falta

- [ ] Conferir em outra IA os problemas da etapa visual
- [ ] Medir a repetibilidade: rodadas da mesma PR trazem achados diferentes
- [ ] Medir o falso positivo, com uma PR sem defeitos
- [ ] Editar, incluir e reexecutar cenários
- [ ] Usar o que foi visto na execução para resolver achados incertos
- [ ] Revisar só o que mudou quando a PR recebe commits
- [ ] Comparar imagens da base com as da PR
- [ ] Executar no Windows Sandbox ou em uma máquina virtual
- [ ] Comentários por linha no GitHub
- [ ] Uso do aplicativo na tela no Ubuntu

## Provas da versão anterior

### Resultado da prova (24/12/2026)

| Rodada | Agentes | Cenários | Tempo | Defeitos plantados encontrados | Veredito |
|---|---|---|---|---|---|
| Terminal | gpt-6.2-sol | 6 | 17 min | 9 de 9 | Reprovar |
| Interface | gpt-6.2-sol | 3 | 10 min | 9 de 9 | Reprovar |
| Terminal, modelos econômicos | Claude Haiku e gpt-6-luna | 4 | 10 min | 9 de 9 | Reprovar |

### Prova em PR real (24/12/2026, Frontend-CLI, PR 28, 85 arquivos, Haiku e gpt-6-luna)

| Rodada | Tempo | Cenários | Achados de código | Veredito |
|---|---|---|---|---|
| 1 | 30 min | 2 falharam, 3 bloqueados, 1 não testado | 3 confirmados | Aprovar com ressalvas |
| 2, com as correções | 23 min | 4 de 4 passaram | 3 confirmados, todos diferentes dos da rodada 1 | Aprovar com ressalvas |

A rodada 1 expôs falhas do Revisor: fechar uma janela contava como interferência, os cenários dependiam de IA
conectada e um teste do projeto com limite de tempo falhou por 33 ms. A rodada 2 ainda trouxe um alarme falso na
parte visual (`aria-current` existe no código, mas não aparece na árvore de elementos).

O exemplo é pequeno (3 arquivos), e parte das skills foi ajustada depois da primeira rodada. O número mostra
que o fluxo funciona; não é uma medida do que esperar em PRs grandes. Falta medir também o falso positivo,
com um PR sem defeitos. O relatório da segunda rodada está em `exemplos/relatorio`.

## Fontes

- Claude Code: [modo headless](https://code.claude.com/docs/en/headless.md), [permissões](https://code.claude.com/docs/en/permissions.md), [referência da CLI](https://code.claude.com/docs/en/cli-reference.md)
- Codex: [modo não interativo](https://learn.chatgpt.com/docs/non-interactive-mode.md), [skills](https://learn.chatgpt.com/docs/build-skills.md), [sandbox no Windows](https://learn.chatgpt.com/docs/windows/windows-sandbox)
- Plugins lidos no disco: `code-review` e `pr-review-toolkit` (Anthropic); `adversarial-review` (Codex)
- [Teste de apps Windows com IA (Microsoft)](https://learn.microsoft.com/en-us/windows/apps/develop/ai-assisted/testing) e [checklist de acessibilidade](https://learn.microsoft.com/en-us/windows/apps/design/accessibility/accessibility-checklist)
- [Google Engineering Practices](https://google.github.io/eng-practices/review/reviewer/looking-for.html)
- [10 heurísticas de usabilidade (NN/g)](https://www.nngroup.com/articles/ten-usability-heuristics/)
- [FlaUI.Tool](https://www.nuget.org/packages/FlaUI.Tool)

### O que cada fonte mudou no projeto

| Fonte | O que foi aproveitado |
|---|---|
| `code-review` (Anthropic) | Revisores independentes, validação por outra sessão, lista do que não é achado |
| `pr-review-toolkit` | Lente de falhas silenciosas e lente de testes por comportamento, não por cobertura |
| `adversarial-review` (Codex) | Postura de tentar derrubar a mudança; cada achado diz o que quebra, por quê, impacto e correção |
| Microsoft | Estados separados (passou, falhou, bloqueado, não testado); acionar um controle por automação não prova uso por teclado |
| Google | Ler o arquivo inteiro, não só o diff; dizer o que não foi revisado |
| NN/g | Critérios de UX |
