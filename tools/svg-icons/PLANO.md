# SVG e ícones: plano

SVGs criados a partir de uma descrição ou de uma imagem, e conjuntos de ícones prontos para cada sistema.

## Para quem e por quê

Quem desenvolve e precisa de um ícone ou de uma ilustração simples no estilo do projeto, sem abrir um programa de desenho, e do ícone do aplicativo em todos os tamanhos.

## Primeira versão

1. **Criar:** descrição, estilo (traço, preenchido, duas cores, ilustração), tamanho da grade, cores e uma referência opcional (imagem ou outro desenho). A IA devolve de 1 a 4 variações, que aparecem conforme ficam prontas.
2. **Ajustar:** pedir mudanças em palavras ("mais fino", "sem a sombra"), editar o código com destaque de erros e mudar cores, espessura e pontas por controles. Desfazer e refazer.
3. **Importar:** abrir, soltar ou colar um SVG, ou uma imagem de referência para a IA redesenhar.
4. **Limpar:** tirar o que não serve, arredondar números e mostrar quanto diminuiu.
5. **Exportar:** SVG, componente React, PNG de 1 a 4096 pixels e conjuntos de ícone:
   - Windows: `.ico` com 16, 24, 32, 48, 64, 128 e 256
   - Web: `favicon.ico`, `icon.svg`, PNG de 180, 192 e 512, versão mascarável, o `manifest` e o trecho do HTML
   - Android: `mipmap` de cada densidade, com o ícone adaptável
   - iOS: 1024 sem transparência, no `AppIcon.appiconset` do Xcode
6. **Biblioteca:** os desenhos guardados, com busca.

## Decisões

### Segurança

- **O desenho é lido, filtrado e escrito de novo.** Um leitor de XML próprio e pequeno monta uma árvore, só o que está na lista do permitido passa, e o texto que sai é escrito a partir da árvore. O original nunca segue adiante. Procurar o que é perigoso no texto e apagar não serve: basta o navegador ler um trecho de um jeito diferente da busca.
- **Leitor próprio, e não uma biblioteca.** O DOMPurify precisa de um DOM, que o processo principal não tem, e a mesma função precisa rodar nos dois lados: na página, a cada letra digitada, e no principal, antes de gravar. Ele também precisa dizer em que linha está o erro, para o editor. São menos de 200 linhas, sem entidades externas nem DTD.
- **`<style>` não sai, mas o que ele diz é aplicado.** Arquivos do Illustrator pintam tudo por classes. As regras simples viram atributos em cada elemento, e a folha some. Isso evita CSS perigoso (`@import`, `url()`), e deixa as cores ao alcance dos controles e do React.
- **Animações saem.** `<animate>` e `<set>` conseguem trocar um endereço depois da conferência.
- **Imagens embutidas** só em PNG, JPEG, GIF ou WebP. Um SVG dentro do SVG não é aceito.
- **Há limites:** 1 MB, 20 mil elementos, 100 níveis, e 50 mil elementos depois de repetir os `<use>`. Poucas linhas de `<use>` dentro de `<use>` viram milhões de formas e travam a página.
- **Na tela, sempre dentro de `<img>`**, que não roda scripts nem busca endereços. É a segunda barreira: uma falha no filtro ainda não teria onde rodar.
- **O limite de tamanho vale também para o que é gravado.** Formatado, um desenho cresce, e acima do limite ele não abriria mais.
- **O processo principal filtra de novo** tudo o que grava, desenha ou manda para a IA, porque a página não é confiável.

### Desenhar o PNG

- **`canvas` em uma janela escondida, isolada e sem rede**, e não uma foto da janela como em `scripts/icon.mjs`. A foto depende da escala da tela: em 150%, um ícone de 16 sairia com 24. O `canvas` dá os pixels exatos, e foi conferido antes de decidir.
- **PNG e ICO são escritos aqui, a partir dos pixels.** A App Store recusa um PNG com canal de transparência, mesmo sem nenhum ponto transparente, e o Chromium não promete tirar o canal. Com um codificador próprio, de poucas linhas, o arquivo de 1024 sai em RGB, com certeza.
- **No `.ico`, 256 em PNG e os outros em bitmap.** É o que a documentação do Windows descreve. O Explorer aceita PNG em todos, mas programas mais antigos não.
- **A janela é fechada depois de cada exportação.** Uma janela escondida seguraria o programa aberto.

### Conjuntos de ícone

- **Margem de segurança garantida por conta.** O desenho cabe no círculo que o sistema nunca corta: 80% do lado no mascarável da web e 66 de 108 dp no Android. Quem quiser maior muda a margem.
- **Fundo obrigatório onde o sistema exige:** iOS, `apple-touch-icon`, mascarável e Android. Nos outros ele é opcional.
- **Cada exportação vai para uma pasta nova.** Se o nome existir, ganha um número. Nada é gravado por cima. No arquivo único, quem pergunta é a janela de salvar do Windows.

### IA

- **Uma pergunta com todas as variações**, e não uma para cada. Gasta menos do limite do usuário e as variações saem diferentes entre si, porque a IA vê as anteriores.
- **Não há segunda tentativa automática.** Se nenhum desenho prestar, a tela diz por que e o usuário decide se gasta de novo.
- **O nome vem do `<title>`** que a IA escreve. Depois ele sai do desenho, para não virar uma dica ao passar o mouse.
- **A IA responde sem ferramentas,** em uma pasta vazia. Só ler não basta como limite: sem isso, o Codex abriu um arquivo de outra pasta quando um teste pediu. Um desenho importado pode trazer um pedido escondido, e assim não há o que ele alcance. A opção `tools: false` do `ask` desliga terminal, arquivos, busca, plugins e servidores MCP.

### Guardar

- **Tudo se salva sozinho,** com os passos de desfazer. Fechar o programa não perde nada, nem um código pela metade.
- **As variações não escolhidas ficam em "Criações"**, até o usuário apagar. Elas custaram limite de uso.
- **SQLite**, como no resto do projeto, em `data\svg-icons\library.db`.

### Limpar

- **SVGO**, a única biblioteca própria. Encurtar os números de um traçado sem mudar o desenho é difícil, e ele é o padrão do mercado. Rodam só as partes que não mudam a estrutura: formas não viram traçados e traçados não são unidos, para o desenho continuar editável.
- O filtro roda antes e depois dele.

## Fora da primeira versão

- Mexer nos pontos do desenho com o mouse
- Ícone monocromático do Android 13 e versões escura e tingida do iOS 18: precisam de um desenho próprio
- `.icns` do macOS: o usuário pediu Windows, web, Android e iOS
- Seletores de CSS com espaço, `>` ou `:`. A tela avisa quando havia algum

## Pronta quando

- [x] Um SVG com script é limpo e nada dele roda: `tests/read.test.ts`, e `e2e/edit.mjs` no programa aberto, que também confere que nada é buscado na rede
- [x] O `.ico` gerado abre no Windows com todos os tamanhos: `tests/icons.test.ts` abre o arquivo com o decodificador do próprio Windows e confere tamanhos e cores
- [x] Os conjuntos exportados têm os arquivos e tamanhos certos: a lista em `tests/icons.test.ts`, e os arquivos de verdade em `e2e/export.mjs`
- [x] O Codex real cria e ajusta um ícone, no modelo mais barato: `tests/live/codex.live.ts`, em 23/12/2026
