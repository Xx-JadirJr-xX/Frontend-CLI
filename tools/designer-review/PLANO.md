# Designer Review: plano

Compara a aplicação de verdade com o protótipo de referência, e aponta o que ficou diferente, onde e quanto.

## Para quem e por quê

Quem recebe um protótipo feito no Claude Design e precisa conferir se a tela pronta ficou igual. Hoje isso é feito no olho, tela por tela.

## A referência: os protótipos do Claude

O Claude Design exporta HTML, PNG, PDF e **ZIP**. O usuário pediu "ler o DIP do Claude", que é esse conjunto. Por dentro, o canvas guarda:

- `project/canvas.json`: o índice. `boards` tem uma entrada por tela, com posição, tamanho (`w`, `h`), título e página. `order` é a ordem de empilhamento, `pages` são as páginas e `launch` é por onde começar.
- `project/<nome>.dc.html`: uma tela em cada arquivo, em HTML com partes próprias: `<x-dc>`, `<helmet>`, `{{valores}}`, `<sc-for>`, `<sc-if>` e `<dc-import>`. Um script `support.js` monta a tela.

**O que não está documentado é o conteúdo exato do ZIP exportado.** A leitura aceita as duas formas (o canvas, com `.dc.html`, e o HTML já pronto), reconhece pelo conteúdo e não pelo nome, e diz o que não entendeu. Falta conferir com um ZIP de verdade, que só o usuário tem.

Também servem de referência: uma pasta com HTML, imagens PNG, JPEG ou WebP e o endereço de um site. PDF não: não tem elementos para medir, e o mesmo protótipo sai em PNG.

## O alvo: a aplicação de verdade

1. **Sites**, inclusive o servidor local do projeto. A ferramenta abre, navega, clica, digita, rola e espera.
2. **Programas do Windows**, por acessibilidade (UI Automation), atrás da mesma interface `Target` que os sites usam. Desde a 0.2.0.

## Primeira versão

1. **Projeto de revisão:** referência, alvo e tamanhos de tela. Cada tela do protótipo é ligada a um estado do alvo.
2. **Chegar em cada tela:** gravar os passos, com o usuário navegando, ou descrever em palavras para a IA navegar. Os passos ficam guardados, podem ser editados e rodam de novo sozinhos.
3. **Capturar os dois lados** no mesmo tamanho: imagem e elementos, com texto, posição, tamanho, cores, fonte, espaçamento, bordas e papel de acessibilidade.
4. **Comparar em três camadas:** elementos, imagem e IA.
5. **Interação:** passar o mouse, focar, abrir menus e testar as ligações entre telas do protótipo.
6. **Resultado:** lado a lado, sobreposto com controle e com marcações. Cada achado tem gravidade, medida, trecho da tela e pode ser aceito, ignorado ou comentado. Relatório em HTML e Markdown.
7. **Repetir** depois da correção e mostrar o que foi resolvido, o que continua e o que é novo.

## Decisões

### Ler a referência

- **O protótipo é copiado** para a pasta do projeto de revisão. A revisão continua igual se o original mudar ou sumir, e a página só alcança a cópia. "Atualizar referência" lê o original de novo.
- **`support.js`: usa o do pacote, e na falta dele um nosso.** O arquivo não faz parte do canvas, e não se sabe se o ZIP o traz. O nosso segue o formato publicado: valores, repetição, condição, importação, estado e eventos. Se o do pacote não montar a tela, o nosso é tentado e isso é avisado.
- **O protótipo é servido por um endereço próprio** (`prototype:`), e não por `file:`. Assim caminhos que começam em `/` funcionam, e não existe endereço que leve ao resto do disco.
- **Sem internet, a não ser as fontes do Google**, que são a única rede que o formato permite. O que for bloqueado aparece na tela, e o usuário pode liberar a internet para aquele protótipo.
- **Imagens:** o canvas exporta PNG no dobro do tamanho. A escala é sugerida pela largura e o usuário corrige.
- **O extrator de ZIP é próprio**, e não o da workstation. As regras são outras: o ZIP vem de qualquer lugar, então os limites são menores (500 MB, 5 mil arquivos), e só entram os tipos que uma página usa.

### Navegar e capturar

- **Janelas do Electron com o protocolo de depuração do Chromium**, sem Playwright no pacote. Medido: uma janela fora da tela (`offscreen`) captura em 0,2 s, contra 3 s de uma janela escondida comum, que o Windows deixa a um quadro por segundo.
- **O script de medição roda em um mundo isolado.** A página não o vê nem o altera. O que ele devolve é validado, porque a página pode ser qualquer uma.
- **Papel e nome acessível vêm do próprio Chromium** (`computedRole`, `computedName`), em vez de uma imitação nossa das regras.
- **Os cliques e a digitação são eventos de verdade**, feitos pelo depurador, para o site reagir como reagiria a uma pessoa.
- **A mesma altura de janela nos dois lados**, e captura da página inteira. Uma tela muito alta no canvas é uma página que rola: ela abre em uma janela de altura comum, para `100vh` valer o mesmo nos dois.
- **Animações terminam antes da captura**, e o sistema se declara com movimento reduzido. O relógio não é congelado, porque isso quebra logins e prazos: áreas que mudam podem ser ignoradas.
- **Para achar um elemento de novo:** papel e nome, depois texto, depois o caminho no HTML e só então a posição.
- **A sessão do site fica guardada por projeto**, para o usuário entrar uma vez só. É a do Chromium, a ferramenta não a lê. Um botão a apaga.

### Comparar

- **Os elementos viram uma lista do que se vê**: textos, caixas, imagens e campos. O HTML do protótipo e o da aplicação quase nunca têm a mesma estrutura, então comparar as árvores apontaria diferenças que ninguém enxerga.
- **O espaço é medido entre vizinhos**, e não pela posição na página. Senão, um título 8 px mais alto faria tudo abaixo dele virar achado.
- **Uma causa, um achado.** Se falta um elemento, o espaço em volta dele não é apontado. Se falta uma caixa, o que havia dentro não é contado de novo.
- **A diferença de imagem só vira achado onde os elementos não explicam nada.** Quando a referência é uma imagem, ela é a única camada além da IA.
- **Um achado ignorado volta se a medida mudar.** Ignorar "14 px no lugar de 16" não esconde "9 px no lugar de 16".

### Programas do Windows

- **Um programa pequeno em C#** (`reader`) lê e usa a janela, e conversa com a ferramenta por linhas de JSON. Compila com o `csc.exe` do próprio Windows, em menos de um segundo, e pesa 40 KB. Uma biblioteca nativa no Node custaria mais do que isso em tamanho e em risco de derrubar a ferramenta.
- **O programa diz o texto, o tipo e o lugar de cada controle. O resto vem da imagem**: caixas, bordas, cantos, cores e a espessura das letras. O protótipo é medido do mesmo jeito, para o que cada programa suaviza contar igual dos dois lados.
- **Textos terminam onde as letras terminam**, nos dois lados. O espaço que cada programa reserva em volta delas é diferente e ninguém vê.
- **Cada coisa fica na menor caixa em volta dela**, nos dois lados, porque a árvore de um programa não se parece com a de uma página.
- **O que o programa não conta, como uma linha ou um ícone, é procurado na imagem** antes de ser dado como faltando.
- **Clicar e digitar pela acessibilidade**, sem o mouse. Em programas antigos, por uma mensagem que não espera a resposta: um botão que abre uma janela prenderia a leitura até ela fechar.
- **Teclas e mouse só depois de conferir que a janela da frente é a do programa.**

### A revisão conduzida pela IA

- **O veredito é calculado, e não escrito pela IA** (`src/shared/coverage.ts`). Ela pode opinar, marcar o que não existe e explicar o que não conseguiu abrir. Dizer que uma tela está igual, só uma comparação sem diferenças diz.
- **Nada fica de fora em silêncio:** terminar é recusado enquanto houver tela sem comparação e sem motivo, e o que foi medido antes da revisão não conta.
- **É o mesmo caminho do agente de fora.** A conversa usa o CLI do usuário com um servidor só, a ligação da workstation, sem arquivos, comandos nem os servidores do usuário. Um bilhete a deixa usar a revisão que o usuário escolheu, sem perguntar de novo.

### IA

- **Opcional.** As medidas não dependem dela, e ela nunca apaga um achado: só dá gravidade, separa conteúdo de defeito e explica.
- **Ela escolhe de uma lista fechada de ações**, sobre elementos numerados. Não escreve código nem seletores.
- **O que pede confirmação é decidido pelo nosso código**, e não por ela: enviar formulário, comprar, apagar, sair da conta e ir para outro site. A pergunta é feita em uma janela do sistema.
- **O texto das páginas vai marcado como dado**, entre marcas com um número sorteado a cada pedido.
- **Senhas:** o campo aparece para a IA como "o usuário preenche", sem valor. Na gravação, o passo guarda só que ali havia uma senha, e ao repetir a janela aparece para o usuário digitar.

### Guardar

- **Arquivos em pastas**, e não um banco: um `project.json` por revisão e uma pasta por execução, com as imagens. São poucos registros, e as imagens já seriam arquivos.

## Cuidados

- **Protótipo e alvo são páginas de fora.** Sem Node, sem permissões, sem downloads, sem `file:`. O texto delas não é instrução para a IA.
- O ZIP pode trazer caminhos maliciosos ou ser gigante.
- Fontes ainda carregando e dados que mudam geram falso alarme. Esperar a página sossegar e permitir ignorar áreas.

## Pronta quando

| O que | Onde é provado |
|---|---|
| Um protótipo de exemplo em cada forma (canvas, HTML pronto e PNG) é lido, com as telas nos tamanhos certos | `e2e/references.mjs`, `e2e/claude-design.mjs` e `tests/reference.test.ts` |
| Um site de exemplo com defeitos plantados (cor, espaço, texto, elemento faltando) tem todos apontados, com as medidas certas, e nenhum alarme na versão correta | `e2e/review.mjs` e `tests/compare.test.ts` |
| Uma sequência com clique, digitação e troca de tela é gravada e repetida | `e2e/steps.mjs` |
| Um programa do Windows igual ao protótipo não tem alarme, e os defeitos plantados em outro são apontados com as medidas | `e2e/windows.mjs`, `e2e/windows-steps.mjs` e `tests/window.test.ts` |
| Um agente faz a revisão inteira, e o que ele não pode fazer é recusado | `e2e/agent.mjs`, `e2e/audit.mjs` e `tests/coverage.test.ts` |
| O ZIP malicioso é recusado, e a página de teste não alcança nada fora dela | `tests/reference.test.ts` e `e2e/references.mjs` |

## Depois

- Partes de um site dentro de `iframe`, que hoje só entram na imagem
- Conferir a leitura com um ZIP exportado pelo Claude Design
