# AI Compare: plano

O mesmo pedido em vários modelos, com os resultados lado a lado, para escolher com base no que cada um fez.

## Para quem e por quê

Quem usa o Claude Code e o Codex e quer saber qual modelo, e com quanto esforço, resolve melhor cada tipo de pedido, antes de gastar o limite no mais caro.

## Primeira versão

1. **Montar a comparação:** um pedido, imagens ou arquivos de apoio e de 2 a 6 participantes. Cada participante é uma IA, um modelo e um esforço.
2. **Rodar ao mesmo tempo:** as respostas aparecem em colunas enquanto chegam, com tempo, tokens e custo estimado. Cada uma pode ser parada sozinha, e uma falha não derruba as outras.
3. **Comparar:** colunas com rolagem conjunta, resposta formatada ou como texto, e diferenças entre duas respostas.
4. **Julgar:** o usuário escolhe a melhor e anota o motivo. Opcional: uma IA avalia às cegas, sem saber qual modelo escreveu cada uma, com critérios que o usuário define.
5. **Histórico:** comparações guardadas, com um placar por modelo e por tipo de pedido. Exportar em Markdown.

## Segunda versão

- Comparar trabalho em código: cada participante em uma cópia do projeto, com o resultado em alterações de arquivos e o comando de teste do projeto rodado em cada cópia.
- Conjuntos de pedidos, para rodar vários de uma vez.

## Como fazer

- `ask`, em `@platform/main/ask`, faz uma pergunta e devolve texto, uso e tempo. É a base de tudo aqui.
- As IAs entram com `agents: createAgents` em `runApp`. Modelos vêm de `window.app.listModels`.
- Sem projeto escolhido, as IAs rodam em uma pasta vazia da própria ferramenta, para que nenhuma leia arquivos do usuário por acaso.
- O histórico fica em um banco SQLite na pasta de dados da ferramenta.

## Cuidados

- Avisar quantas perguntas serão feitas e a quais contas, antes de rodar. Cada comparação gasta o limite de todas.
- Na avaliação às cegas, embaralhar a ordem e esconder os nomes de verdade, inclusive no texto das respostas.
- O custo é uma estimativa do Claude. O Codex não informa. Não somar os dois como se fossem iguais.

## Pronta quando

- Uma comparação de três participantes roda com CLIs simulados, com uma falhando e outra parada no meio
- O placar e a exportação batem com o que foi guardado
- Um teste com o Codex real compara dois esforços do modelo mais barato
