# Revisão: Cinevia

25 de dezembro de 2026 às 19:20. Aplicação: http://127.0.0.1:59249

## Cobertura

Com diferenças: 5

Revisão completa do protótipo Cinevia contra a aplicação em http://127.0.0.1:59249, com links verificados. Cinco telas do protótipo e um estado extra (Início com mouse em Assistir) foram comparados. Não alterei o código: esta revisão só mede e opina.

O que está pior:

- Catálogo (26 defeitos): a grade tem 4 colunas e o protótipo tem 5, com os mesmos 15 títulos. Isso desloca todos os cards e muda a largura deles (224 px contra 284 px). O campo de busca tem 220 px contra 320 px e fica mais à esquerda. O filtro "Todos" não aparece como ativo.

- Início (33 defeitos, contando o hover): o botão Assistir é laranja (\#F97316) e o protótipo pede vermelho (\#E50914). O título da linha diz "Continue assistindo" e o protótipo diz "Continuar assistindo". Os espaçamentos verticais das linhas de cards estão diferentes, e a página tem 824 px de altura contra 800 px. O botão Mais informações tem 36 px de altura (protótipo: 48 px) e leva ao Catálogo, quando deveria levar a Detalhes do título.

- Detalhes do título (4 defeitos): falta o botão "+ Minha lista". O título está em peso normal e o protótipo pede negrito. A sinopse está em \#4A4A4A, quase invisível, contra \#E5E5E5 no protótipo. O link "Voltar ao início" leva a Quem está assistindo, e deveria levar a Início.

- Quem está assistindo (9 defeitos): os avatares são círculos e o protótipo usa quadrados. O título tem 32 px contra 40 px. O botão Gerenciar perfis tem 150×32 px contra 200×44 px.

- Configurações (6 medidas, 2 defeitos): Cancelar e Salvar estão alinhados à esquerda; o protótipo os alinha à direita. A medida indica que o botão Salvar está em estado diferente do protótipo, mas as duas imagens parecem iguais em cinza, então isso precisa de conferência visual.

O que se repete: o botão Assistir laranja aparece em Início e no hover; o espaçamento vertical divergente aparece em todas as linhas de cards; o link Mais informações leva ao Catálogo e não aos Detalhes. A grade do catálogo causa vários dos defeitos de largura e posição.

Conteúdo e ruído: os títulos, a sinopse de exemplo e os nomes de perfil são iguais nas duas telas, então não há diferença de conteúdo que pese. As diferenças de identificação dos interruptores em Configurações são ruído: os três interruptores aparecem nas duas telas.

Não verificado: não há tela sem comparação. Nenhuma tela ficou fora da revisão. Não testei estados além dos passos guardados (por exemplo, a busca digitada, a rolagem da página, o estado ativo de cada filtro).

| Tela do protótipo | Veredito | Por quê |
|---|---|---|
| Quem está assistindo | Com diferenças | 9 diferenças. Para a IA, 9 são defeitos e 0 não. |
| Início | Com diferenças | 33 diferenças. Para a IA, 33 são defeitos e 0 não. |
| Detalhes do título | Com diferenças | 4 diferenças. Para a IA, 4 são defeitos e 0 não. |
| Catálogo | Com diferenças | 26 diferenças. Para a IA, 26 são defeitos e 0 não. |
| Configurações | Com diferenças | 6 diferenças. Para a IA, 2 são defeitos e 4 não. |

## Quem está assistindo

1280 × 800. 9 achados. 0 resolvidos desde a última vez.

A tela de perfis aparece com avatares em círculo, título menor e botão "Gerenciar perfis" menor do que no protótipo, que usa quadrados, título maior e botão mais largo.

- [ ] **Botão “Gerenciar perfis”**: O espaço até a esquerda de Botão “Gerenciar perfis” é de 19,7 px no lugar de 44,7 px (alta, em 585, 530)
  - IA: defeito. O botão está deslocado para a esquerda por causa do tamanho diferente.
- [ ] **Título “Quem está assistindo?”**: A fonte tem 32 px no lugar de 40 px (média, em 479, 204)
  - IA: defeito. O título está com 32 px e o protótipo pede 40 px.
- [ ] **Botão “Gerenciar perfis”**: O espaço até o topo de Botão “Gerenciar perfis” é de 5,5 px no lugar de 11,5 px (média, em 585, 530)
  - IA: defeito. O espaço acima do botão é menor que no protótipo.
- [ ] **Botão “Gerenciar perfis”**: A largura é de 150 px no lugar de 200 px (média, em 565, 524)
  - IA: defeito. O botão tem 150 px de largura e o protótipo pede 200 px.
- [ ] **Caixa com “A”**: O arredondamento é de 70 px no lugar de 8 px (baixa, em 312, 292)
  - IA: defeito. Os avatares são círculos na aplicação e quadrados no protótipo.
- [ ] **Caixa com “B”**: O arredondamento é de 70 px no lugar de 8 px (baixa, em 484, 292)
  - IA: defeito. Mesmo problema do avatar B: círculo no lugar de quadrado.
- [ ] **Caixa com “C”**: O arredondamento é de 70 px no lugar de 8 px (baixa, em 656, 292)
  - IA: defeito. Mesmo problema do avatar C: círculo no lugar de quadrado.
- [ ] **Caixa com “I”**: O arredondamento é de 70 px no lugar de 8 px (baixa, em 828, 292)
  - IA: defeito. Mesmo problema do avatar I: círculo no lugar de quadrado.
- [ ] **Botão “Gerenciar perfis”**: A altura é de 32 px no lugar de 44 px (baixa, em 565, 524)
  - IA: defeito. O botão tem 32 px de altura e o protótipo pede 44 px.

## Início

1280 × 800. 16 achados. 0 resolvidos desde a última vez.

Início repete o mesmo padrão em várias linhas: botão Assistir laranja em vez de vermelho, espaçamentos verticais diferentes e o link Mais informações leva ao catálogo.

- [ ] **Link “Assistir”**: O fundo é \#F97316 no lugar de \#E50914 (alta, em 48, 288)
  - IA: defeito. O botão Assistir é laranja e o protótipo pede vermelho.
- [ ] **Título “Continuar assistindo”**: Está escrito “Continue assistindo”, e deveria ser “Continuar assistindo” (alta, em 48, 464)
  - IA: defeito. O título da linha diz 'Continue assistindo'; o protótipo diz 'Continuar assistindo'.
- [ ] **Título “Em alta no Brasil”**: O espaço até Link “Maré Alta” é de 56 px no lugar de 32 px (alta, em 48, 672)
  - IA: defeito. Espaço acima do título 'Em alta no Brasil' diferente do protótipo.
- [ ] **Link “Última Estação”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 288, 504)
  - IA: defeito. Espaçamento vertical das linhas de cards maior do que o protótipo, repetido em todas as linhas.
- [ ] **Link “Sertão Neon”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 528, 504)
  - IA: defeito. Mesmo espaçamento vertical da linha Continue assistindo, repetido.
- [ ] **Link “O Farol”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 768, 504)
  - IA: defeito. Mesmo espaçamento vertical, repetido.
- [ ] **Link “Casa Vazia”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 1008, 504)
  - IA: defeito. Mesmo espaçamento vertical, repetido.
- [ ] **Link “Jardim de Inverno”**: O espaço até Link “Última Estação” é de 96 px no lugar de 72 px (alta, em 288, 712)
  - IA: defeito. Mesmo espaçamento vertical na segunda linha, repetido.
- [ ] **Link “Contramão”**: O espaço até Link “Sertão Neon” é de 96 px no lugar de 72 px (alta, em 528, 712)
  - IA: defeito. Mesmo espaçamento vertical na segunda linha, repetido.
- [ ] **Link “Domingo”**: O espaço até Link “O Farol” é de 96 px no lugar de 72 px (alta, em 768, 712)
  - IA: defeito. Mesmo espaçamento vertical na segunda linha, repetido.
- [ ] **Link “A Travessia”**: O espaço até Link “Casa Vazia” é de 96 px no lugar de 72 px (alta, em 1008, 712)
  - IA: defeito. Mesmo espaçamento vertical na segunda linha, repetido.
- [ ] **Título “Continuar assistindo”**: O espaço até Caixa com “A Noite Mais Longa” é de 56 px no lugar de 32 px (alta, em 48, 464)
  - IA: defeito. O título Continue assistindo está mais afastado da linha de cards que no protótipo.
- [ ] **Link “Mais informações”**: Deveria levar a “Detalhes do título”, e levou a “Catálogo” (alta, em 220, 288)
  - IA: defeito. O botão Mais informações leva ao Catálogo e deveria levar a Detalhes do título.
- [ ] **Link “Mais informações”**: O espaço até o topo de Link “Mais informações” é de 7 px no lugar de 13 px (média, em 256, 295)
  - IA: defeito. Espaço acima do link Mais informações diferente do protótipo.
- [ ] **Página**: A altura é de 824 px no lugar de 800 px (média, em 0, 0)
  - IA: defeito. A página tem 824 px de altura, e o protótipo tem 800 px: sobra rolagem vertical.
- [ ] **Link “Mais informações”**: A altura é de 36 px no lugar de 48 px (baixa, em 220, 288)
  - IA: defeito. O botão Mais informações tem 36 px de altura e o protótipo pede 48 px.

## Detalhes do título

1280 × 800. 4 achados. 0 resolvidos desde a última vez.

Detalhes do título não tem o botão "+ Minha lista", o título não está em negrito, a sinopse está com cor muito apagada e o link de volta leva a Perfis em vez de Início.

- [ ] **Botão “+ Minha lista”**: Não está na aplicação, nem o que há dentro (alta, em 628, 374)
  - IA: defeito. O botão '+ Minha lista' não existe na aplicação.
- [ ] **Link “← Voltar ao início”**: Deveria levar a “Início”, e levou a “Quem está assistindo” (alta, em 48, 122)
  - IA: defeito. O link Voltar ao início leva a Quem está assistindo; deveria levar a Início.
- [ ] **Título “A Noite Mais Longa”**: O peso da fonte é 400 (normal) no lugar de 700 (negrito) (média, em 416, 165)
  - IA: defeito. O título está em peso normal; o protótipo pede negrito.
- [ ] **Texto “Uma cidade sem energia, uma ligação misteriosa e doze hor…”**: A cor do texto é \#4A4A4A no lugar de \#E5E5E5 (média, em 416, 275)
  - IA: defeito. A sinopse está com cor \#4A4A4A, quase invisível sobre o fundo; o protótipo usa \#E5E5E5.

## Catálogo

1280 × 800. 26 achados. 0 resolvidos desde a última vez.

O catálogo tem 4 colunas na aplicação e 5 no protótipo, com os mesmos 15 títulos; o filtro Todos não aparece como ativo e a busca está menor e mais à esquerda. As medidas de espaço à esquerda com -1.184 px são consequência do grid.

- [ ] **Botão “Todos”**: O fundo é \#333333 no lugar de \#FFFFFF (alta, em 48, 184)
  - IA: defeito. O botão Todos não tem fundo branco de estado ativo, como no protótipo.
- [ ] **Link “Casa Vazia”**: O espaço até Campo de busca “Buscar” é de 208 px no lugar de 80 px (alta, em 48, 370)
  - IA: defeito. Os cards estão em 4 colunas; o protótipo tem 5, o que desloca a grade inteira.
- [ ] **Link “Domingo”**: O espaço até Link “O Farol” é de 144 px no lugar de 16 px (alta, em 48, 498)
  - IA: defeito. Mesma causa: a grade de 4 colunas desloca os cards.
- [ ] **Link “Quase Ontem”**: O espaço até Link “Contramão” é de 144 px no lugar de 16 px (alta, em 48, 626)
  - IA: defeito. Mesma causa: a grade de 4 colunas desloca os cards.
- [ ] **Link “Casa Vazia”**: O espaço até Link “O Farol” é de -1.184 px no lugar de 16 px (alta, em 48, 370)
  - IA: defeito. Consequência do grid de 4 colunas; a medida negativa vem do cálculo do espaço entre cards.
- [ ] **Link “Linha 9”**: O espaço até a esquerda da página é de 348 px no lugar de 48 px (alta, em 348, 370)
  - IA: defeito. Card deslocado porque a grade tem 4 colunas.
- [ ] **Link “Domingo”**: O espaço até Link “Contramão” é de -1.184 px no lugar de 16 px (alta, em 48, 498)
  - IA: defeito. Consequência do grid de 4 colunas.
- [ ] **Link “Vento Sul”**: O espaço até a esquerda da página é de 648 px no lugar de 48 px (alta, em 648, 498)
  - IA: defeito. Card na 5ª coluna do protótipo aparece na 1ª linha da aplicação.
- [ ] **Link “Quase Ontem”**: O espaço até Link “Terceiro Ato” é de -1.184 px no lugar de 16 px (alta, em 48, 626)
  - IA: defeito. Consequência do grid de 4 colunas.
- [ ] **Botão “Todos”**: A cor do texto é \#E5E5E5 no lugar de \#141414 (média, em 64, 192)
  - IA: defeito. O texto de Todos está em cor escura sobre fundo claro no protótipo; na aplicação o botão ativo não aparece.
- [ ] **Campo de busca “Buscar”**: A largura é de 220 px no lugar de 320 px (média, em 1012, 122)
  - IA: defeito. O campo de busca tem 220 px de largura e o protótipo pede 320 px.
- [ ] **Link “Maré Alta”**: A largura é de 284 px no lugar de 224 px (média, em 48, 242)
  - IA: defeito. Cards com 224 px de largura; o protótipo, com 5 colunas, usa 284 px.
- [ ] **Link “Última Estação”**: A largura é de 284 px no lugar de 224 px (média, em 348, 242)
  - IA: defeito. Mesmo que o anterior: card com largura diferente por causa do número de colunas.
- [ ] **Link “Sertão Neon”**: A largura é de 284 px no lugar de 224 px (média, em 648, 242)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “O Farol”**: A largura é de 284 px no lugar de 224 px (média, em 948, 242)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Casa Vazia”**: A largura é de 284 px no lugar de 224 px (média, em 48, 370)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Linha 9”**: A largura é de 284 px no lugar de 224 px (média, em 348, 370)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Jardim de Inverno”**: A largura é de 284 px no lugar de 224 px (média, em 648, 370)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Contramão”**: A largura é de 284 px no lugar de 224 px (média, em 948, 370)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Domingo”**: A largura é de 284 px no lugar de 224 px (média, em 48, 498)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “A Travessia”**: A largura é de 284 px no lugar de 224 px (média, em 348, 498)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Vento Sul”**: A largura é de 284 px no lugar de 224 px (média, em 648, 498)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Terceiro Ato”**: A largura é de 284 px no lugar de 224 px (média, em 948, 498)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Quase Ontem”**: A largura é de 284 px no lugar de 224 px (média, em 48, 626)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Barro”**: A largura é de 284 px no lugar de 224 px (média, em 348, 626)
  - IA: defeito. Mesmo que o anterior.
- [ ] **Link “Horizonte”**: A largura é de 284 px no lugar de 224 px (média, em 648, 626)
  - IA: defeito. Mesmo que o anterior.

## Configurações

1280 × 800. 6 achados. 0 resolvidos desde a última vez.

Configurações tem os mesmos três interruptores nas duas telas. Os botões Cancelar e Salvar ficam à esquerda na aplicação e à direita no protótipo. As diferenças de interruptores são divergência de identificação, não visual.

- [ ] **Chave “Baixar só no Wi-Fi”**: Não está na aplicação, nem o que há dentro (alta, em 699, 293)
  - IA: imperceptível. O interruptor Baixar só no Wi-Fi aparece nas duas telas; a divergência é de identificação dos elementos, não visual.
- [ ] **Chave “Notificações do Windows”**: Não está na aplicação, nem o que há dentro (alta, em 699, 365)
  - IA: imperceptível. O interruptor Notificações do Windows aparece nas duas telas; é divergência de identificação.
- [ ] **Botão “Cancelar”**: O espaço até a esquerda da página é de 48 px no lugar de 476 px (alta, em 48, 446)
  - IA: defeito. Os botões Cancelar e Salvar estão alinhados à esquerda; o protótipo os alinha à direita.
- [ ] **Chave “Baixar só no Wi-Fi”**: Está na aplicação, mas não no protótipo (média, em 699, 293)
  - IA: imperceptível. Mesmo interruptor Baixar só no Wi-Fi, marcado como sobra só por causa da identificação.
- [ ] **Caixa de 44 × 24**: Está na aplicação, mas não no protótipo (média, em 699, 365)
  - IA: imperceptível. Mesma caixa do interruptor Notificações, presente nas duas telas.
- [ ] **Botão “Salvar alterações”**: O estado é comum no lugar de desativado (média, em 180, 446)
  - IA: defeito. A medição indica o botão Salvar em estado diferente do protótipo; as duas imagens são parecidas em cinza, então vale conferir.

## Início: mouse em cima de Assistir

1280 × 800. 17 achados. 0 resolvidos desde a última vez.

Com o mouse em Assistir, a aplicação repete os defeitos de Início: botão laranja no lugar de vermelho, copy 'Continue', espaçamentos e o link Mais informações que leva ao catálogo.

- [ ] **Link “Assistir”**: O fundo é \#F97316 no lugar de \#E50914 (alta, em 48, 288)
  - IA: defeito. No hover, o botão Assistir continua laranja; o protótipo usa vermelho.
- [ ] **Título “Continuar assistindo”**: Está escrito “Continue assistindo”, e deveria ser “Continuar assistindo” (alta, em 48, 464)
  - IA: defeito. Título 'Continue assistindo' com copy diferente do protótipo.
- [ ] **Título “Em alta no Brasil”**: O espaço até Link “Maré Alta” é de 56 px no lugar de 32 px (alta, em 48, 672)
  - IA: defeito. Espaçamento da seção Em alta diferente, repetido.
- [ ] **Link “Última Estação”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 288, 504)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Link “Sertão Neon”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 528, 504)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Link “O Farol”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 768, 504)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Link “Casa Vazia”**: O espaço até Caixa com “A Noite Mais Longa” é de 96 px no lugar de 72 px (alta, em 1008, 504)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Link “Jardim de Inverno”**: O espaço até Link “Última Estação” é de 96 px no lugar de 72 px (alta, em 288, 712)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Link “Contramão”**: O espaço até Link “Sertão Neon” é de 96 px no lugar de 72 px (alta, em 528, 712)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Link “Domingo”**: O espaço até Link “O Farol” é de 96 px no lugar de 72 px (alta, em 768, 712)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Link “A Travessia”**: O espaço até Link “Casa Vazia” é de 96 px no lugar de 72 px (alta, em 1008, 712)
  - IA: defeito. Espaçamento vertical dos cards, repetido.
- [ ] **Título “Continuar assistindo”**: O espaço até Caixa com “A Noite Mais Longa” é de 56 px no lugar de 32 px (alta, em 48, 464)
  - IA: defeito. Título Continue assistindo mais afastado da linha de cards.
- [ ] **Link “Mais informações”**: Deveria levar a “Detalhes do título”, e levou a “Catálogo” (alta, em 220, 288)
  - IA: defeito. O botão Mais informações leva ao Catálogo, e deveria levar a Detalhes do título.
- [ ] **Link “Mais informações”**: O espaço até o topo de Link “Mais informações” é de 7 px no lugar de 13 px (média, em 256, 295)
  - IA: defeito. Espaço acima do link Mais informações diferente do protótipo.
- [ ] **Página**: A altura é de 824 px no lugar de 800 px (média, em 0, 0)
  - IA: defeito. A página tem 824 px de altura, e o protótipo tem 800 px.
- [ ] **Link “Assistir”**: A opacidade é de 100% no lugar de 85% (baixa, em 48, 288)
  - IA: defeito. Opacidade do botão no hover é 100%; o protótipo usa 85%.
- [ ] **Link “Mais informações”**: A altura é de 36 px no lugar de 48 px (baixa, em 220, 288)
  - IA: defeito. O botão Mais informações tem 36 px de altura, e o protótipo pede 48 px.
