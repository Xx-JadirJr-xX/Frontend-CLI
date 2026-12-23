# AI Test Generator

Cenários de teste gerados a partir do seu projeto: do que testar até o teste automatizado que roda.

Usa o Claude Code ou o Codex que você já instalou e em que já entrou. Precisa de pelo menos um deles para gerar. Sem nenhum, ainda dá para escrever, exportar e rodar.

## Recursos

- **Três pontos de partida:** arquivos do projeto, as alterações do Git que ainda não têm commit, ou uma descrição da funcionalidade, escrita ou trazida de um arquivo de texto
- **Cenários prontos para revisar:** título, tipo, prioridade, preparação, passos, resultado esperado e a linha do código ou o requisito que motivou cada um. A IA só lê o projeto
- **Revisão em tabela:** aceitar, recusar, editar, escrever à mão e reordenar. O que você escreve é salvo na hora
- **Pedir mais:** "mais casos de erro" soma aos que existem, sem repetir. Os recusados também não voltam
- **Referências conferidas:** um cenário que aponta para um arquivo ou linha que não existe fica marcado. Se o trecho mudou de lugar, ele é reencontrado
- **Exportação** em Markdown, CSV para o Excel e Gherkin em português, para um arquivo ou para copiar
- **Testes automatizados** no estilo do projeto. Você confere cada arquivo, corrige se quiser e escolhe o que gravar. Um arquivo que mudou desde a comparação não é gravado por cima
- **Execução** do comando de teste do projeto, com o resultado ligado a cada cenário. Parar encerra o comando e tudo o que ele abriu
- **Histórico por projeto:** os conjuntos de cenários, as execuções e os arquivos que já têm cenários e testes

## Como o resultado chega ao cenário

Cada cenário tem um código, como `CT-12`, único no projeto. O teste traz esse código no nome, e o relatório do executor diz se ele passou. Você também pode escrever um teste à mão com o código no nome.

O comando é proposto conforme o projeto e pode ser editado. `{arquivos}` vira os testes escolhidos, `{relatorio}` um arquivo temporário para o relatório, e `{pasta}` a pasta dele.

| Reconhecido | Relatório |
|---|---|
| Vitest, Jest, Mocha | JSON |
| `node --test`, Playwright, pytest | JUnit XML |
| Maven, Gradle | JUnit XML, na pasta em que eles já gravam |
| .NET | TRX |

Outro executor também serve, se souber gravar JUnit XML. Sem relatório, a tela mostra a saída e se o comando terminou com erro, mas não o resultado de cada cenário.

## Atalhos

| Atalho | O que faz |
|---|---|
| `Ctrl+N` | Novos cenários |
| `Ctrl+Enter` | Gerar, na tela de novos cenários |
| `Ctrl+O` | Escolher a pasta do projeto |
| `Ctrl+0` | Visão do projeto |
| `Ctrl+1`, `Ctrl+2`, `Ctrl+3` | Cenários, testes e execuções do conjunto |
| `Ctrl+E` | Exportar |
| `Ctrl+,` | Configurações |
| `Ctrl+Shift+P` | Todos os comandos |
| `Ctrl+Shift+H` | Abrir a Dev Workstation |

Na tabela de cenários:

| Tecla | O que faz |
|---|---|
| `↑`, `↓` | Ir para o anterior ou o próximo |
| `Enter`, `Esc` | Abrir e fechar o texto |
| `A`, `R` | Aceitar, recusar. De novo, desfaz |
| `Alt+↑`, `Alt+↓` | Mudar de lugar |
| `Delete` | Excluir |

## Limites

- Vão para a IA até 120 mil caracteres dos arquivos escolhidos. O que não couber vai em parte ou só pelo nome, e a tela diz quais foram.
- Arquivos que costumam guardar chaves, como `.env` e `*.pem`, não são oferecidos, abertos nem enviados. Uma chave escrita no meio do código vai junto com ele.
- As alterações são as que ainda não têm commit. Um branch inteiro ainda não pode ser o alvo.
- Requisitos em PDF ou Word precisam ser copiados ou exportados como texto.
- O modo de testar é procurado na raiz da pasta escolhida. Em um repositório com vários projetos, escolha a pasta de um deles.
- A ferramenta só cria arquivos, ou altera os que são testes. Nunca muda o código do projeto, nem grava em pastas ocultas ou em `node_modules`.
- Só um comando com `{arquivos}` pode rodar apenas os testes de um conjunto. Os propostos para Maven, Gradle e .NET rodam sempre todos.
- O comando roda com `CI=1`, para os executores que ficam observando arquivos terminarem.
- Onde o PowerShell é bloqueado, parar encerra os processos filhos do comando, mas um que tenha se separado deles pode ficar.
- Ficam guardadas as 20 últimas execuções de cada conjunto, com o fim da saída de cada uma.
- O caminho todo foi testado com o Codex real. Com o Claude, só com um CLI simulado: o da máquina de desenvolvimento está sem login.

O pacote tem cerca de 1,3 MB.

## Para desenvolver

Além de `check` e `e2e`, há um teste com o Codex real, no modelo mais barato. Ele usa a sua conta:

```
npx vitest run --config tools/ai-test-generator/vitest.live.config.ts
```

O plano e as decisões estão em [PLANO.md](PLANO.md).
