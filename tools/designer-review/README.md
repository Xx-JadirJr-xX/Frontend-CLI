# Designer Review

Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente, onde e quanto.

## Como usar

1. Crie uma revisão com o **protótipo** e o **endereço da aplicação**, que pode ser o servidor local do seu projeto.
2. Cada tela do protótipo vira uma tela da revisão. Se for preciso navegar até ela na aplicação, abra **Passos** e grave o caminho.
3. Compare. Aceite, ignore ou comente cada achado, e salve o relatório.
4. Depois de corrigir, compare de novo: a ferramenta mostra o que foi resolvido, o que continua e o que é novo.

## Recursos

- **Protótipos do Claude Design**: o canvas (`canvas.json` e arquivos `.dc.html`), páginas em HTML e imagens PNG, JPEG ou WebP, em ZIP, pasta ou arquivo. Um site publicado também serve. A forma é reconhecida pelo conteúdo, e o que não foi entendido aparece na tela
- **Elementos medidos**: texto, cor, fonte, tamanho, espaço entre vizinhos, borda, cantos, sombra, estado e o que falta ou sobra. A comparação é pelo que se vê, então o HTML dos dois lados pode ser diferente
- **Imagem**: lado a lado, sobreposta ou só a diferença. O que a imagem mostra e as medidas não explicam vira um achado
- **Passos**: gravados enquanto você navega, ou procurados por uma IA a partir de uma descrição. Podem ser editados e se repetem sozinhos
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
| `Alt+Home` | Todas as revisões |
| `Ctrl+Shift+P` | Todos os comandos |

## Privacidade e segurança

- O protótipo e a aplicação abrem isolados: sem acesso ao computador, sem permissões e sem downloads. O protótipo só usa a internet se você liberar, menos para as fontes do Google.
- Senhas e códigos não são guardados. Quando um passo pede um, a janela da aplicação aparece para você digitar. Endereços com usuário e senha, como `https://usuario:senha@site`, são recusados.
- A sessão da aplicação fica guardada por revisão, para você não entrar toda vez. **Esquecer a sessão da aplicação**, em Protótipo e aplicação, a apaga.
- As imagens das telas só vão para uma IA quando você pede. Ela não tem ferramentas, então nada escrito em uma página a faz ler seus arquivos.
- Antes de a IA enviar um formulário, comprar, apagar ou sair da conta, você é consultado. O mesmo vale ao repetir passos que comprem, apaguem ou saiam. O reconhecimento é por palavras em português e inglês: marque **Perguntar** nos passos que ele não pegar.

## Limites conhecidos

- A leitura foi testada com os arquivos de um design feito no Claude Design. **O ZIP que ele exporta ainda não**: o que mais vem dentro dele não é documentado. No Claude Design, ele fica em **Share**, **Export**, **Entire project**.
- Imagens enviadas ao canvas ficam fora dos arquivos dele. Se não vierem no ZIP, aparecem em branco e isso é avisado.
- Quando o protótipo vem sem o `support.js`, as telas são montadas por uma versão nossa. Componentes de um sistema de design (`x-import`) não são montados, e isso é avisado.
- PDF não é lido. Exporte em PNG.
- Só sites. Aplicativos do Windows ficam para a segunda versão.
- O que está dentro de um `iframe`, de um `canvas` ou é feito com `::before` e `::after` só entra na imagem, sem medidas.
- Diferenças de até 1,5 px não são apontadas.
- Imagens não têm elementos: só a comparação de imagem e a IA funcionam com elas.
- A imagem vai até 16.000 px de altura, e são medidos até 5.000 elementos por tela.
- O que muda sozinho, como relógios e anúncios, aparece como diferença. Use **Ignorar uma área**.
- Ficam guardadas as últimas 20 execuções de cada revisão.
- As opiniões de IA e a navegação foram testadas com o Codex real. O Claude, só com um CLI simulado.

O pacote tem cerca de 0,7 MB.
