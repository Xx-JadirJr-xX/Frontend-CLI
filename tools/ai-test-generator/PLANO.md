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

**Fica para depois:** requisitos em PDF ou Word, escolher uma pasta inteira como alvo, projetos com várias configurações de teste em subpastas, medir a cobertura de linhas.

## Decisões

### O conteúdo vai no pedido, com linhas numeradas

Os arquivos escolhidos e o diff do Git vão escritos no pedido, até 120 mil caracteres. A IA ainda pode ler o resto do projeto. Motivos: ela cita linhas certas quando as vê numeradas, e o resultado não depende de ela conseguir usar as próprias ferramentas de leitura. O que não couber vai só pelo nome, e a tela diz quais foram.

Arquivos que costumam guardar chaves, como `.env` e `*.pem`, não são oferecidos nem enviados.

### Resposta em JSON, conferida item a item

Cada cenário é validado sozinho. Se algum vier errado, a ferramenta pede uma correção, uma vez. Depois disso os bons ficam, e a tela diz quantos foram descartados. Se nada se aproveita, a resposta original fica à vista e os cenários que já existiam não mudam.

### Todo cenário tem um código, e o código liga o teste ao cenário

O código, como `CT-12`, é único no projeto e nunca é reaproveitado. O teste gerado tem de trazê-lo no nome (`CT-12` ou `ct_12`, onde o nome é um identificador). Ligar pelo título quebraria na primeira edição, e ligar por arquivo e linha quebraria no primeiro ajuste. A prévia avisa quando falta um teste com o código de um cenário.

### O resultado vem de um relatório, não do texto da tela

Cada executor escreve o texto de um jeito, e ele muda entre versões. Quase todos sabem gravar um relatório: JUnit XML (`node --test`, pytest, Playwright, Maven, Gradle), JSON (Vitest, Jest, Mocha) ou TRX (.NET). O comando mostrado traz `{relatorio}`, que vira um arquivo temporário fora do projeto. Sem relatório, a ferramenta mostra a saída e o código de término, e diz que não sabe o resultado de cada cenário. Ela nunca adivinha.

### Parar encerra tudo

`taskkill /T` segue de pai para filho. Um processo cujo pai já terminou escapa, e isso acontece com servidores iniciados por testes. O comando roda dentro de um Job Object do Windows, criado por um PowerShell que o antecede: quando ele termina, por qualquer motivo, o Windows encerra tudo o que nasceu ali. Medido: um neto solto do pai é encerrado, a 0,9 s de custo por execução. Onde o PowerShell for bloqueado, vale o `taskkill`.

### Rodar sempre passa por uma janela do sistema

O comando roda código do projeto. A página não consegue responder a essa pergunta. Quem repete o mesmo comando pode dispensá-la até fechar a ferramenta.

### Gravar testes

- A IA só propõe. A ferramenta grava, um arquivo por vez, só os marcados.
- Um arquivo novo é criado com a opção que falha se ele já existir. Um que já existe só é gravado se for igual, byte a byte, ao que foi lido para a prévia.
- O destino é conferido depois de seguir os links, pasta por pasta.
- Arquivos que existem só podem ser alterados se forem testes. Pastas ocultas e `node_modules` são recusadas.
- A proposta fica guardada até ser gravada ou descartada, com o que o usuário mudou nela.

### As referências são conferidas toda vez que aparecem

O projeto muda depois da geração. A IA devolve também o texto da linha, então a ferramenta acha o trecho mesmo que ele tenha mudado de lugar. O que não existe mais é marcado, e o cenário continua na lista.

### O que se escreve é salvo na hora

Não há botão de salvar nos cenários. O texto é guardado enquanto se digita. O que não puder ser salvo, como um cenário sem título, continua na tela com o motivo, e a saída do programa avisa.

### CSV com ponto e vírgula

O Excel em português separa colunas por ponto e vírgula, e só reconhece os acentos com a marca de UTF-8 no começo. Células que começam como fórmula ganham um apóstrofo, porque o texto vem de uma IA e o Excel a executaria.

## Cuidados

- Nunca gravar por cima de um arquivo que mudou, nem fora da pasta do projeto, inclusive por links.
- O comando de teste roda código do projeto. Só em pastas confiáveis, com o comando à vista e um botão de parar que encerra também os processos filhos.
- Um cenário que aponta para um arquivo ou linha que não existe tem de ser marcado, não escondido.

## Pronta quando

- Com uma IA simulada, vai do alvo ao teste gravado e rodado em um projeto de exemplo
- Uma resposta fora do formato não quebra a tela nem perde os cenários que já existiam
- As exportações são conferidas em teste, inclusive textos com vírgulas, aspas e quebras de linha
- O Codex real gera cenários para um arquivo pequeno, no modelo mais barato
