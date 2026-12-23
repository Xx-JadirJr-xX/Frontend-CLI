# AI Compare

O mesmo pedido em vários modelos, com os resultados lado a lado, para escolher com base no que cada um fez. Usa o Claude Code e o Codex já instalados e com login feito pelo usuário. Precisa de pelo menos um deles.

## Recursos

- **Montagem:** um pedido, imagens e arquivos de apoio, e de 2 a 6 participantes. Cada um é uma IA, um modelo e um esforço. Antes de rodar, a tela diz quantas perguntas serão feitas e em qual conta
- **Respostas ao mesmo tempo**, em colunas, com tempo, tokens e custo estimado. Cada uma pode ser parada sozinha, e quem falhou ou foi parado pode tentar de novo
- **Leitura lado a lado:** rolagem conjunta, resposta formatada ou como texto, e as diferenças entre duas respostas
- **Sua escolha:** a melhor ou empate, com o motivo
- **Avaliação às cegas**, opcional: uma IA dá notas pelos critérios que você escrever. A ordem é sorteada, e os nomes de modelos e empresas são escondidos, inclusive dentro das respostas
- **Histórico** com busca no pedido, nas respostas e nas anotações
- **Placar** por modelo e esforço, separado por tipo de pedido
- **Exportação** em Markdown

## Atalhos

| Atalho | O que faz |
|---|---|
| `Ctrl+N` | Nova comparação |
| `Ctrl+Enter` | Comparar |
| `Ctrl+.` | Parar tudo o que está rodando |
| `Ctrl+D` | Diferenças entre duas respostas |
| `Ctrl+E` | Exportar em Markdown |
| `Ctrl+Shift+P` | Todos os comandos e as comparações |

## O que os números dizem

- **Tempo:** do envio ao fim da resposta. O do Claude inclui abrir o programa dele, o que acontece a cada pergunta. O Codex já está aberto.
- **Tokens:** incluem as instruções do próprio CLI. No Codex, uma pergunta de uma linha já passa de 15 mil tokens de entrada, quase todos em cache.
- **Custo:** é uma estimativa do Claude Code, e não uma cobrança. O Codex não informa, e por isso os dois nunca são somados.
- **Placar:** só conta as comparações em que você escolheu. Respostas que falharam aparecem à parte e não são derrotas.

## Limites

- Uma comparação ou avaliação por vez.
- As IAs trabalham em pastas vazias da ferramenta, só com cópias dos arquivos anexados, e tudo o que precisa de aprovação é recusado. Nenhum projeto é entregue a elas, mas o modo de leitura do Codex alcança outros arquivos do computador, como no terminal.
- As suas instruções gerais do Claude Code e do Codex continuam valendo, assim como o que você já liberou neles. Isso inclui a pesquisa na web do Codex, se estiver ligada.
- Um modelo pode responder sem abrir o arquivo anexado. Nos testes isso aconteceu duas vezes com esforço leve. Se o arquivo for essencial, peça no texto que ele seja aberto.
- Cada arquivo anexado pode ter até 20 MB. Pastas não são aceitas.
- Esconder os nomes não esconde o estilo. Um modelo que avalia a própria resposta tende a preferi-la, e a tela avisa.
- Todos os participantes do Codex usam o mesmo processo. Se ele cair, falham juntos.
- O CLI do Claude só foi testado em uma versão simulada, porque a máquina de desenvolvimento está sem login nele.

## Testes

```
npm run check -- ai-compare
npm run e2e -- ai-compare
npx vitest run --config tools/ai-compare/vitest.live.config.ts
```

O último faz três perguntas ao Codex real, com o `gpt-6-luna`. Rode quando mudar a conversa com as IAs.

O plano, com as decisões e o que fica para a segunda versão, está em [PLANO.md](PLANO.md). Pacote: 1,4 MB.
