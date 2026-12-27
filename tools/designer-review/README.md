# Designer Review

Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente, onde e quanto. Em um pull request, revisa também o código e junta os dois em um veredito.

## Como usar

1. Crie uma revisão com o **protótipo** e a **aplicação**: o endereço de um site, que pode ser o servidor local do seu projeto, ou a janela de um programa do Windows.
2. Cada tela do protótipo vira uma tela da revisão. Se for preciso navegar até ela na aplicação, abra **Passos** e grave o caminho.
3. Compare, ou abra **Cobertura** e clique em **Revisar tudo** para a IA fazer isso sozinha, tela por tela. Aceite, ignore ou comente cada achado, e salve o relatório.
4. Depois de corrigir, compare de novo: a ferramenta mostra o que foi resolvido, o que continua e o que é novo.

## Revisar um pull request

1. Clique em **Revisar uma PR** e cole o endereço dela no GitHub. Para uma mudança que ainda não virou PR, escolha a pasta do repositório e os dois branches.
2. Para revisar o visual também, escolha a revisão que tem o protótipo e abra a aplicação **com o código da PR**.
3. Escolha a IA e clique em **Revisar**. O código e as telas são revisados ao mesmo tempo.

| Etapa | O que acontece |
|---|---|
| Leitura da PR | Baixa o repositório para uma cópia própria. A sua pasta não é tocada |
| Entendimento | A IA diz o que muda, que telas são afetadas e o que pode quebrar |
| Revisão do código | Cinco revisores separados: lógica, falhas silenciosas, segurança e dados, interface, testes e integração |
| Conferência dos achados | Outra conversa, da outra IA quando há duas, tenta derrubar cada achado. O que ela refuta não conta |
| Revisão visual | Compara todas as telas com o protótipo, e a IA separa defeito de conteúdo de exemplo |

O veredito segue regras fixas, e não a opinião da IA:

- **Reprovar**: há um achado crítico ou alto confirmado no código.
- **Inconclusivo**: nada grave, mas algo não foi coberto. Uma etapa falhou, uma tela não foi verificada, um achado grave ficou sem confirmação ou a PR muda a interface e nenhum protótipo foi ligado.
- **Aprovar com ressalvas**: achado médio confirmado, tela diferente do protótipo ou verificação do GitHub que não passou.
- **Aprovar**: o restante.

O relatório sai em HTML, em Markdown ou como comentário na PR, depois que você confirma.

O que cada revisor procura está em `platform/main/pull/skills`.

## Recursos

- **Protótipos do Claude Design**: o canvas (`canvas.json` e arquivos `.dc.html`), páginas em HTML e imagens PNG, JPEG ou WebP, em ZIP, pasta ou arquivo. Um site publicado também serve. A forma é reconhecida pelo conteúdo, e o que não foi entendido aparece na tela
- **Protótipo no navegador**: um site publicado, também um que peça login. Em **Protótipo e aplicação**, **Entrar na conta do protótipo** abre a janela dele para você entrar. Telas sem endereço próprio são alcançadas com passos gravados no protótipo
- **Programas do Windows**, só no Windows: a janela recebe o tamanho do protótipo, é medida e volta ao que era. Ela pode ficar atrás das outras, e o seu mouse quase nunca é usado
- **Cobertura**: cada tela do protótipo com um veredito: conforme, com diferenças, não implementada ou não verificada, com o motivo. Quem decide são as medidas, e não a IA: uma tela só fica conforme quando foi comparada e só sobrou o que você ignorou. O relatório completo junta todas as telas
- **Revisar com a IA**: o Claude Code ou o Codex navega pela aplicação, compara todas as telas, separa defeito de conteúdo de exemplo e escreve o resumo. Ela só termina depois de comparar cada tela ou dizer por que não conseguiu. Você acompanha a conversa e pode intervir
- **Agentes**: o mesmo no terminal ou no IA Desktop. O Claude Code e o Codex criam a revisão, acham o caminho até cada tela, comparam e leem as diferenças. Conecte-os em **Ambiente**, na Dev Workstation, e peça, por exemplo: "compare o protótipo C:\prototipo.zip com a janela do Loja"
- **Elementos medidos**: texto, cor, fonte, tamanho, espaço entre vizinhos, borda, cantos, sombra, estado e o que falta ou sobra. A comparação é pelo que se vê, então o HTML dos dois lados pode ser diferente
- **Imagem**: lado a lado, sobreposta ou só a diferença. O que a imagem mostra e as medidas não explicam vira um achado
- **Passos**: gravados enquanto você navega, na aplicação ou no protótipo, ou procurados por uma IA a partir de uma descrição. Podem ser editados e se repetem sozinhos
- **Estados**: a mesma tela com o mouse sobre um botão, com o foco em um campo ou depois de um clique, nos dois lados
- **Ligações**: os links entre telas do protótipo são testados na aplicação
- **IA, se você quiser**: olha as duas imagens, separa defeito de conteúdo de exemplo e aponta o que nenhuma medida mostra. Ela nunca tira um achado
- **Relatório** em HTML, com as imagens, ou em Markdown

## Atalhos

| Atalho | O que faz |
|---|---|
| `F5` | Comparar esta tela |
| `Shift+F5` | Comparar todas. Testa as ligações também, se a opção estiver marcada |
| `F8`, `Shift+F8` | Próximo achado, anterior |
| `Ctrl+N` | Nova revisão |
| `Ctrl+Shift+N` | Revisar um pull request |
| `Alt+Home` | Todas as revisões |
| `Ctrl+Shift+P` | Todos os comandos |

## Privacidade e segurança

- O protótipo e a aplicação abrem isolados: sem acesso ao computador, sem permissões e sem downloads. O protótipo só usa a internet se você liberar, menos para as fontes do Google.
- Senhas e códigos não são guardados. Quando um passo pede um, a janela da aplicação aparece para você digitar. Endereços com usuário e senha, como `https://usuario:senha@site`, são recusados.
- As sessões da aplicação e de um protótipo com login ficam guardadas por revisão, para você não entrar toda vez. **Esquecer a sessão**, em Protótipo e aplicação, as apaga.
- Um agente só usa uma revisão depois que você permite, em uma janela do sistema, e a permissão vale até a conversa dele terminar. Ele não digita senhas, e o que envia, compra ou apaga pede outra permissão. **Parar** o interrompe.
- As imagens e os textos do que um agente revisa vão para a IA que você usa nele. Veja se a sua empresa permite.
- Em um programa do Windows, a ferramenta só lê e usa a janela que você escolheu e as que ela abrir. Ao gravar, o que você digita é lido do campo, e nunca do teclado.
- As imagens das telas só vão para uma IA quando você pede. A que opina e procura passos não tem ferramentas, e a que faz a revisão só tem as ações desta. Nada escrito em uma página faz uma IA ler seus arquivos.
- Em uma PR, o código vai para a IA escolhida, e para a outra se ela conferir os achados. Nada da PR é executado, e a IA não alcança seus arquivos: só tem ações que leem aquele repositório. A leitura no GitHub usa o login do GitHub CLI (`gh`), que a ferramenta não vê.
- Antes de a IA enviar um formulário, comprar, apagar ou sair da conta, você é consultado. O mesmo vale ao repetir passos que comprem, apaguem ou saiam. O reconhecimento é por palavras em português e inglês: marque **Perguntar** nos passos que ele não pegar.

## Limites conhecidos

- A leitura foi testada com os arquivos de um design feito no Claude Design. **O ZIP que ele exporta ainda não**: o que mais vem dentro dele não é documentado. No Claude Design, ele fica em **Share**, **Export**, **Entire project**.
- Imagens enviadas ao canvas ficam fora dos arquivos dele. Se não vierem no ZIP, aparecem em branco e isso é avisado.
- Quando o protótipo vem sem o `support.js`, as telas são montadas por uma versão nossa. Componentes de um sistema de design (`x-import`) não são montados, e isso é avisado.
- PDF não é lido. Exporte em PNG.
- O que está dentro de um `iframe`, de um `canvas` ou é feito com `::before` e `::after` só entra na imagem, sem medidas.
- Diferenças de até 1,5 px não são apontadas. Em programas do Windows, até 2,5 px.
- Letras desenhadas uma fração de pixel ao lado também não: o Google entrega mais de uma versão da mesma fonte, e cada lado pode receber uma.
- Imagens não têm elementos: só a comparação de imagem e a IA funcionam com elas.
- A imagem vai até 16.000 px de altura, e são medidos até 5.000 elementos por tela.
- Nos programas do Windows:
  - Quase nenhum conta a cor e a fonte. A cor, o tamanho e a espessura das letras são medidos na imagem e dados como "cerca de". O nome da fonte só é comparado quando o programa o diz. Sombras, degradês, transparência e altura da linha não são comparados.
  - Só entra o que cabe na janela. Para o resto, crie outra tela com o passo de rolar.
  - A tela do computador precisa estar ligada e desbloqueada. Com ela apagada, alguns programas param de se desenhar, e a comparação é recusada.
  - A janela não pode estar minimizada. Um programa que roda como administrador não pode ser lido.
  - Programas feitos com Electron só dizem o que mostram quando a ferramenta os abre. Feche-o antes e escolha o arquivo dele.
  - Programas que desenham os próprios controles dão só a imagem.
  - Passar o mouse, pôr o foco e apertar teclas trazem a janela para a frente. As ligações entre telas não são testadas.
  - Foram testados WPF, WinForms, Win32 e Electron, com o Windows em 100% de escala.
- Nas PRs:
  - A ferramenta não compila nem abre o código da PR, e não executa cenários de teste. Quem abre a aplicação na versão certa é você, e nenhuma medida confirma que é ela. Para isso existe o [Revisor de PR](../pr-reviewer/README.md).
  - Uma diferença do protótipo pode já existir antes da PR.
  - Precisa do Git e, para o GitHub, do GitHub CLI com login. Repositórios de outros serviços só pela pasta.
  - Uma PR por vez. A revisão da mesma PR pode trazer achados diferentes a cada vez.
  - Precisa ser aberta pela Dev Workstation, que faz a ligação com a IA.
- O que muda sozinho, como relógios e anúncios, aparece como diferença. Use **Ignorar uma área**.
- Ficam guardadas as últimas 20 execuções de cada revisão, e a última de cada tela.
- Uma revisão com a IA leva de meio minuto a um minuto por tela, e gasta do seu plano. Se ela parar no meio, as telas que faltam aparecem como não verificadas. Escreva para ela continuar.
- As opiniões de IA e a navegação foram testadas com o Codex real. O Claude, só com um CLI simulado.

O leitor de janelas, `window-reader.exe`, é feito do código em `reader`, com o compilador que vem no Windows.
