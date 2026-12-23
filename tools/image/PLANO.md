# Imagem: plano

Editor e conversor de imagens. Tudo no computador do usuário, sem enviar nada para fora.

## Primeira versão

### Conversor
1. Vários arquivos ou pastas de uma vez, por botão ou arrastando. Pastas incluem as subpastas.
2. Entrada: PNG, JPEG, WebP, GIF, AVIF, BMP, TIFF, SVG e ICO. Saída: PNG, JPEG, WebP e AVIF.
3. Qualidade, tamanho máximo, manter ou tirar os dados da foto (local, câmera), nome dos arquivos e pasta de destino.
4. Antes de converter, uma prévia lado a lado com o tamanho de cada versão. Depois, quanto diminuiu.
5. Progresso e erro por arquivo, com cancelamento. Um arquivo ruim não interrompe os outros.

### Editor
1. Cortar (livre ou em proporções), endireitar, girar, espelhar, redimensionar e mudar o tamanho da tela.
2. Brilho, contraste, saturação, temperatura, nitidez e desfoque, sempre com a original preservada.
3. Marcar: setas, retângulos, texto, numeração, e borrar ou cobrir uma área.
4. Desfazer e refazer, zoom, comparar com a original e guardar as edições para continuar depois.
5. Abrir da área de transferência e copiar o resultado.

## Segunda versão

Camadas, remover o fundo, receitas para aplicar a mesma edição em várias imagens, entrada em HEIC, saída em GIF.

## Decisões

### Motor: `sharp` lê e grava, a página desenha

| | `sharp` 0.35 | Chromium |
|---|---|---|
| Lê | PNG, JPEG, WebP, GIF, AVIF, TIFF, SVG | PNG, JPEG, WebP, GIF, AVIF, BMP, ICO, SVG |
| Grava | Todos os da lista | PNG, JPEG e WebP. **Não grava AVIF** |
| Dados da foto e perfil de cor | Lê, converte e grava | Descarta, sem dizer o que havia |
| JPEG de 12 megapixels | Lê em 63 ms, grava em 84 ms | Parecido, mas passa pela página |
| Pacote | 20 MB, 9 MB compactado | Nada |
| Licença | Apache 2.0, e LGPL 3 na `libvips`, uma DLL separada | A do Electron |

O Chromium sozinho deixaria de fora o TIFF e o AVIF, que estão no pedido, e o controle dos dados da foto. Por isso o `sharp` entra, mesmo com 9 MB a mais. A LGPL permite este uso porque a `libvips` vai como um arquivo separado, que pode ser trocado. O pacote leva os avisos de licença.

- **BMP e ICO têm um leitor próprio**, pequeno e testado. O `sharp` distribuído não os lê, e a alternativa seria mandar arquivos desconhecidos para a página.
- **O motor roda em um processo à parte.** Ele abre arquivos de qualquer origem com código em C. Se um arquivo o derrubar, o processo volta e o que estava aberto é refeito, um de cada vez. Só o arquivo que o derruba de novo, sozinho, falha.
- **O formato é reconhecido pelo conteúdo**, não pela extensão.
- **Um SVG não busca nada de fora:** ele é lido da memória, sem endereço de origem.

### As edições são dados, em três grupos

A edição guarda a original intacta e uma descrição do que fazer com ela:

1. **Operações de forma**, em ordem: cortar, girar, espelhar, endireitar, redimensionar, mudar a tela.
2. **Ajustes de cor e nitidez**, um valor para cada.
3. **Marcas**, nas coordenadas da imagem como está agora.

Uma lista única, com tudo na ordem em que foi feito, parecia mais simples, mas tinha dois defeitos: mexer no brilho mudaria a cor das setas já desenhadas, e mover uma seta feita antes de um corte exigiria desfazer o corte. Nos três grupos, cortar ou girar leva as marcas junto, e elas continuam editáveis.

Desfazer guarda cada descrição anterior, que tem poucos KB, e não cópias da imagem.

### Uma função desenha a prévia e o arquivo

`render(original, edições)` é TypeScript puro sobre os pixels e roda em um worker da página. Só setas, texto e números usam o canvas do Chromium, em uma camada transparente que é somada no fim. A prévia parada mostra exatamente os pixels que vão para o arquivo. Durante um arraste, a mesma função roda sobre uma cópia menor para acompanhar o mouse, e ao soltar volta para a completa.

Alternativas recusadas:

- **Desenhar com o `sharp`:** o texto sairia com outra largura do que aparece na tela, e cada movimento do mouse atravessaria dois processos.
- **WebGL:** mais rápido, mas o resultado muda de uma placa de vídeo para outra.

### Cores

Tudo é convertido para sRGB ao ler, com o perfil da imagem. É o que todo programa mostra igual. O custo é perder as cores além do sRGB das fotos de celulares novos.

### Dados da foto

"Manter" não copia o bloco original: grava de novo só uma lista conhecida (data, câmera, lente, exposição, local, autor, direitos e descrição). O `sharp` diz que ignora o bloco original ao gravar outro, mas leva a miniatura junto: um teste mostrou isso, e por isso só os pixels passam adiante. Assim nunca vão junto a miniatura embutida, os blocos secretos dos fabricantes e as prévias, que mostrariam a foto antes do corte ou sem a área escondida. O padrão é tirar tudo.

### Esconder uma área

- **Cobrir** pinta com uma cor opaca. Nada sobra.
- **Borrar** reduz a área a no máximo 8 pontos de cor no lado maior, cada um a média de pelo menos 6 × 6 pixels, e só então suaviza. Um desfoque comum, ou um mosaico fino, pode ser desfeito quando se conhece a letra do texto. Com tão poucos pontos não sobra o que recuperar.
- Endireitar ou girar depois de esconder nunca descobre um pedaço: a área cresce para conter a antiga.

### Guardar as edições

Cada imagem editada ganha uma pasta nos dados da ferramenta, com uma cópia da original, as edições e uma miniatura **do resultado**. É gravado a cada mudança, então fechar não perde nada. A miniatura antiga é apagada junto com cada mudança, porque poderia mostrar o que acabou de ser escondido. A cópia da original evita que a edição se perca quando o arquivo é movido ou alterado, e é o único jeito para uma imagem colada. O preço é espaço em disco e o fato de que a original, com o que foi escondido no resultado, fica guardada ali até o usuário apagar a edição. A tela diz isso.

### Gravar

- O conversor nunca grava por cima de nada: se o nome existe, o novo ganha um número.
- O editor grava onde o usuário escolher na janela do Windows, que já pergunta antes de substituir.
- A página recebe identificadores e nomes, nunca caminhos, e não escolhe onde gravar.

## Cuidados

- **Nunca gravar por cima da original** sem o usuário pedir.
- Respeitar a rotação que a câmera grava na foto e o perfil de cor.
- Imagens enormes ou corrompidas não derrubam a ferramenta: limite de pixels, tempo máximo e erro por arquivo.
- Uma animação só continua animada em WebP. Nos outros formatos vai o primeiro quadro, e a tela avisa.

## Pronta quando

Cada item é mostrado por um teste:

- [x] Um lote com um arquivo corrompido no meio converte os outros e aponta o que falhou: `tests/main.test.ts` e `e2e/convert.mjs`
- [x] Um arquivo que derruba o motor não interrompe o lote: os mesmos
- [x] O arquivo salvo é igual à prévia, comparado em pixels: `e2e/editor.mjs`
- [x] Os dados da foto somem quando pedido, conferido no arquivo, em cada formato: `tests/codec.test.ts`
- [x] Uma área escondida não aparece no arquivo, nem em miniaturas, com os dados da foto mantidos: `tests/pixels.test.ts`, `tests/codec.test.ts` e `tests/main.test.ts`
- [x] A original e os arquivos que já existiam continuam iguais, byte a byte: `e2e/convert.mjs` e `e2e/editor.mjs`
- [x] Todos os formatos de entrada abrem, pelo conteúdo, e a foto deitada sai em pé: `tests/codec.test.ts`
- [x] Fechar e abrir de novo continua a edição de onde parou: `e2e/editor.mjs`
- [x] O pacote baixado abre e converte, e não só o compilado: `e2e/package.mjs`
