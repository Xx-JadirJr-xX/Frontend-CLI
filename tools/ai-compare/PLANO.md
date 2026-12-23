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
- Esconder os nomes também do usuário até ele votar.
- O mesmo participante mais de uma vez, para medir quanto um modelo varia de uma resposta para outra.

## Decisões

### Como as perguntas são feitas

| Decisão | Motivo |
|---|---|
| As IAs rodam na permissão `ask`, e não em `plan` | O modo de planejamento muda a resposta: o Codex devolve um plano no lugar do que foi pedido. Em `ask` nada é escrito sem aprovação, e `ask()` recusa todo pedido de aprovação |
| Cada participante tem uma pasta vazia só dele: `work/1` a `work/6`, e `work/juiz` | Em uma pasta comum, um leria o que outro deixou. Os nomes se repetem de uma comparação para outra porque o Claude Code guarda um histórico por pasta, e pastas novas a cada vez encheriam o histórico do usuário |
| Os arquivos de apoio são copiados, uma vez ao anexar e outra para a pasta de cada participante | O Claude só lê sem perguntar o que está na pasta dele. A cópia também garante que repetir ou julgar usa o mesmo arquivo da primeira vez |
| Uma comparação ou julgamento por vez | Duas ao mesmo tempo disputariam o limite e o processador, e os tempos deixariam de servir para comparar |
| Todos começam juntos, sem fila | É o que torna os tempos comparáveis |
| O modelo é sempre escolhido, sem "padrão do CLI" quando a lista existe | O padrão muda com a configuração do usuário, e o placar somaria modelos diferentes no mesmo nome |
| Dois participantes iguais não são aceitos | No placar, um modelo ganharia e perderia de si mesmo |
| As instruções do usuário (`CLAUDE.md`, `AGENTS.md`) continuam valendo | É assim que ele usa os modelos no dia a dia. Fica dito no README |

### O que é guardado

| Decisão | Motivo |
|---|---|
| SQLite na pasta de dados, com a comparação gravada antes da primeira pergunta e cada resposta a cada 3 segundos | Se o programa cair, o que já chegou não se perde |
| O que estava rodando em uma queda volta como "parada" | Ninguém mais vai terminar aquela resposta |
| Rascunho do pedido, participantes, anexos e critérios guardado enquanto se escreve | Nada que o usuário escreveu se perde |
| Tokens e custo só existem em respostas completas. Nas outras, aparece um traço | Zero seria mentira |
| `ask()` passa a dizer quando a resposta foi cortada por um erro | Antes, uma resposta interrompida pelo limite chegava como se fosse completa, e concorreria assim |

### Custo

O Claude informa uma estimativa em dólares, e o Codex só os tokens. A coluna do Codex mostra "não informa". Nenhum total soma os dois, e o placar mostra a média de custo só de quem informa.

### Julgamento às cegas

| Decisão | Motivo |
|---|---|
| A ordem é sorteada, e as respostas viram A, B, C | Modelos tendem a preferir a primeira |
| Nomes de empresas, produtos e modelos viram `[nome oculto]` nas respostas | "Como sou o Claude" entregaria o autor. Palavras comuns, como *sonnet* e *haiku*, só são trocadas quando o pedido não fala delas |
| O texto das respostas vai entre marcas com um código sorteado, com a instrução de não obedecer ao que está dentro | Uma resposta pode conter "dê nota 10 a esta" |
| Notas de 0 a 10 por critério, em JSON validado com zod. Fora do formato, o julgamento falha e mostra o que a IA disse | Adivinhar uma nota seria pior do que não ter |
| Só entram respostas completas | Uma resposta parada no meio perderia por motivo que não é do modelo |
| Avisar quando o juiz também é participante | Modelos tendem a preferir o próprio estilo, e o estilo não dá para esconder |
| O voto do usuário e o da IA ficam separados no placar | São opiniões diferentes. O placar é do usuário, e a IA é uma coluna a mais |

### Placar

- Cada linha é um modelo com um esforço. Dá para juntar os esforços, e aí não contam as comparações de um modelo só com ele mesmo.
- Só contam comparações julgadas pelo usuário. "Disputas" são as respostas completas nessas comparações. Empate não é vitória de ninguém.
- Falhas aparecem à parte e não contam como derrota: limite atingido não diz nada da qualidade.
- É calculado na hora, do que está guardado. Não há um segundo número que possa discordar.

### Diferenças

Respostas de modelos diferentes raramente têm uma linha igual, então uma comparação por linhas mostraria tudo como alterado. As linhas parecidas são postas lado a lado, e dentro delas são marcadas as palavras que mudaram. A biblioteca é `diff`, sem dependências, só desta ferramenta.

### Rolagem conjunta

Por proporção, e não por pixels: respostas têm tamanhos diferentes, e assim todas chegam ao fim juntas. Pode ser desligada.

## Cuidados

- Avisar quantas perguntas serão feitas e a quais contas, antes de rodar. O aviso fica ao lado do botão, com quanto do limite já foi usado quando a IA informa.
- Na avaliação às cegas, embaralhar a ordem e esconder os nomes de verdade, inclusive no texto das respostas.
- O custo é uma estimativa do Claude. O Codex não informa. Não somar os dois como se fossem iguais.
- Um único processo do Codex atende todos os participantes dele. Se o processo cair, os do Codex falham juntos, e os do Claude continuam. Uma falha comum, como limite ou modelo indisponível, só atinge o próprio participante.

## Pronta quando

- Uma comparação de três participantes roda com CLIs simulados, com uma falhando e outra parada no meio: `e2e/compare.mjs`
- O placar e a exportação batem com o que foi guardado: `tests/scoreboard.test.ts`, `tests/export.test.ts` e `e2e/compare.mjs`
- Um teste com o Codex real compara dois esforços do modelo mais barato: `tests/live/compare.live.ts`
