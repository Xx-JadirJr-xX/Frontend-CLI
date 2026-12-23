# Designer Review: plano

Compara a aplicação de verdade com o protótipo de referência, e aponta o que ficou diferente, onde e quanto.

## Para quem e por quê

Quem recebe um protótipo feito no Claude Design e precisa conferir se a tela pronta ficou igual. Hoje isso é feito no olho, tela por tela.

## A referência: os protótipos do Claude

O Claude Design exporta HTML, PNG, PDF e **ZIP**. O usuário pediu "ler o DIP do Claude", que é esse conjunto. Por dentro, o canvas guarda:

- `project/canvas.json`: o índice. `boards` tem uma entrada por tela, com posição, tamanho (`w`, `h`), título e página. `order` é a ordem, `pages` são as páginas e `launch` é por onde começar.
- `project/<nome>.dc.html`: uma tela em cada arquivo, em HTML com partes próprias: `<x-dc>`, `<helmet>`, `{{valores}}`, `<sc-for>`, `<sc-if>` e `<dc-import>`. Um script `support.js` monta a tela.

**O que não está documentado é o conteúdo exato do ZIP exportado.** A leitura precisa aceitar as duas formas (o canvas, com `.dc.html`, e o HTML já pronto), reconhecer pelo conteúdo e não pelo nome, e dizer com clareza o que não entendeu. Pedir ao usuário um ZIP de verdade assim que houver leitura básica.

Também servem de referência: uma pasta com HTML, imagens PNG e o endereço de um site.

## O alvo: a aplicação de verdade

1. **Sites**, inclusive o servidor local do projeto. A ferramenta abre, navega, clica, digita, rola e espera. É o primeiro alvo.
2. **Aplicativos do Windows**, por acessibilidade (UI Automation). Segunda versão, atrás da mesma interface que os sites usam.

## Primeira versão

1. **Projeto de revisão:** referência, alvo e tamanhos de tela. Cada tela do protótipo é ligada a um estado do alvo.
2. **Chegar em cada tela:** gravar os passos, com o usuário navegando, ou descrever em palavras para a IA navegar. Os passos ficam guardados, podem ser editados e rodam de novo sozinhos.
3. **Capturar os dois lados** no mesmo tamanho: imagem e a árvore de elementos, com texto, posição, tamanho, cores, fonte, espaçamento, bordas e papel de acessibilidade.
4. **Comparar em três camadas:**
   - *Elementos:* ligar os equivalentes e medir as diferenças: "botão Salvar: 14 px no lugar de 16 px", "faltou o ícone", "a cor é #4353C4, e não #4F46E5".
   - *Imagem:* diferença visual, com tolerância para suavização de texto.
   - *IA:* olha as duas imagens e os números, separa o que importa do que é só conteúdo diferente e explica em palavras.
5. **Interação:** passar o mouse, focar, abrir menus e testar as ligações entre telas do protótipo.
6. **Resultado:** lado a lado, sobreposto com controle e com marcações. Cada achado tem gravidade, medida, trecho da tela e pode ser aceito, ignorado ou comentado. Relatório em HTML e Markdown.
7. **Repetir** depois da correção e mostrar o que foi resolvido, o que continua e o que é novo.

## Como fazer

- O alvo e o protótipo abrem em janelas isoladas do Electron, cada uma com sessão própria. O protocolo de depuração do Chromium (`webContents.debugger`) navega, captura e lê os estilos.
- Uma interface `Target` (abrir, agir, capturar, encerrar) separa a navegação do resto. Sites e aplicativos do Windows são duas implementações.
- Para achar um elemento de novo, preferir papel e nome acessível, depois texto, e só então posição.
- A comparação de elementos é uma função pura sobre as duas árvores, com exemplos pequenos nos testes.
- `ask`, em `@platform/main/ask`, com imagens, para a camada de IA e para navegar por descrição.

## Cuidados

- **Protótipo e alvo são páginas de fora.** Nada delas roda com acesso ao computador nem à ferramenta: sem Node, sem permissões, sem downloads, e com `file:` limitado ao protótipo aberto. O texto delas não é instrução para a IA.
- O ZIP pode trazer caminhos maliciosos ou ser gigante. Usar as mesmas proteções de `workstation/src/main/unpack.ts`.
- Ao navegar por descrição, a IA escolhe entre ações permitidas. Enviar formulários, comprar, apagar e sair da conta pedem confirmação. Senhas são digitadas pelo usuário e nunca guardadas nem enviadas à IA.
- Animações, relógios, fontes ainda carregando e dados que mudam geram falso alarme. Congelar o que der e permitir ignorar áreas.

## Pronta quando

- Um protótipo de exemplo em cada forma (canvas, HTML pronto e PNG) é lido, com as telas nos tamanhos certos
- Um site de exemplo com defeitos plantados (cor, espaço, texto, elemento faltando) tem todos apontados, com as medidas certas, e nenhum alarme na versão correta
- Uma sequência com clique, digitação e troca de tela é gravada e repetida
- O ZIP malicioso é recusado, e a página de teste não alcança nada fora dela
