# Visual, UX e acessibilidade

Abra o app, passe pelas telas afetadas pelo PR e avalie cada critério. Coloque dados de exemplo antes: tela
vazia esconde problemas.

## Roteiro

1. Tela inicial no tamanho padrão: árvore e imagem.
2. Liste as janelas e telas que o PR alterou e visite **todas**, uma imagem de cada. Se ficam em outras janelas,
   abra cada uma pelo app, avalie e feche antes da próxima. Tela que você não tentou abrir não é `unverified`:
   volte e abra.
3. Estados afetados: com dados, vazio, selecionado, mensagem, menu aberto.
4. `ui_resize` para pequeno (tente 400x300), padrão e largo (1400x900). Imagem em cada um. Se a janela parar em um
   tamanho maior, esse é o mínimo do app: avalie nele.
5. Só teclado: percorra com `tab` e `shift+tab` e conclua a tarefa principal sem mouse.
6. `ui_contrast` nos textos secundários, desabilitados e coloridos, e nos ícones.

Não faça login, compra, publicação nem envio pelo app e não mude configuração do Windows ou de outros programas.

## Critérios

**visual** (`visual`)
- Alinhamento e espaçamento regulares; elementos do mesmo tipo com o mesmo tamanho.
- Hierarquia: a ação principal se destaca e as secundárias não competem.
- Nada cortado, sobreposto ou fora da janela em nenhum tamanho.
- O que o PR trouxe combina com o que já existia.

**uso** (`ux`)
- O app responde a cada ação e mostra o que está acontecendo.
- Nomes e mensagens na língua do usuário; o erro diz o que houve e o que fazer.
- Ação destrutiva pede confirmação ou pode ser desfeita; dá para cancelar.
- Ação impossível aparece desabilitada, não falha depois do clique.
- A função nova é fácil de achar e de entender sem explicação.

**acessibilidade** (`accessibility`)
- Todo controle tem nome (`SEM-NOME` na árvore é problema).
- Contraste de 4,5:1 em texto; 3:1 em texto grande, ícones e borda de controle.
- Tudo alcançável pelo teclado, em ordem lógica e com foco visível.
- Alvo de clique com pelo menos 24x24.
- Nenhuma informação só por cor.

## Resposta

Um item por critério avaliado, com `status`:
- `ok`: você conferiu e está certo.
- `problem`: diga o que viu, onde, a medida e como resolver.
- `unverified`: você tentou e não deu, por exemplo leitor de tela ou alto contraste. Diga o que tentou.

A árvore não mostra tudo o que o leitor de tela recebe: atributos como `aria-current`, `aria-describedby` e
`aria-live` ficam de fora. Antes de dizer que falta um estado ou uma descrição, procure no código da tela.

Gosto pessoal não é problema. Aponte só o que atrapalha alguém ou destoa do próprio app. Em `pictures`,
cite os nomes dos arquivos que `ui_screenshot` devolveu.
