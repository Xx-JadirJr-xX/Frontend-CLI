# Lente: interface pelo código

Leia os arquivos de tela (XAML, WinForms, HTML/CSS, React, Slint, Flutter e afins) e procure:

- tamanho ou margem fixa que corta ou esconde conteúdo na largura mínima, com texto longo ou fonte maior;
- cor fixa: contraste menor que 4,5:1 em texto (3:1 em texto grande e ícones) ou que quebra no tema escuro;
- controle sem nome acessível, sobretudo botão só com ícone; falta de dica;
- informação passada só por cor;
- falta de estado vazio, carregando, erro ou desabilitado;
- botão ativo quando a ação não é possível;
- ordem de Tab errada, foco invisível, ação só pelo mouse;
- ação destrutiva sem confirmação ou desfazer;
- texto fora do padrão do app, com erro de português ou sem tradução;
- trabalho pesado na thread da interface.

Calcule o contraste pelas cores do código quando elas forem fixas.
