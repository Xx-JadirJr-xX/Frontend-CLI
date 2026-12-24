# Imagem

Conversor e editor de imagens. Tudo acontece no seu computador: nenhuma imagem é enviada para fora.

## Conversor

- Vários arquivos e pastas de uma vez, por botão ou arrastando. As subpastas entram junto, e a mesma divisão é mantida no destino
- **Abre** PNG, JPEG, WebP, GIF, AVIF, BMP, TIFF, SVG e ICO. **Grava** em JPEG, PNG, WebP e AVIF
- Qualidade, tamanho máximo, nome dos arquivos e destino. No nome valem `{nome}`, `{largura}`, `{altura}` e `{n}`
- Prévia lado a lado, com o arquivo real e o tamanho dele, inteira ou em 100%
- Progresso, resultado e motivo do erro em cada arquivo. Um arquivo ruim não interrompe os outros
- Os dados da foto (local, câmera, data, autoria) saem do arquivo, a menos que você peça para manter

As originais nunca mudam, e nada é gravado por cima: se o nome já existe, o novo arquivo ganha um número.

## Editor

- Cortar, livre ou em proporções, girar, espelhar e endireitar
- Redimensionar e mudar o tamanho da tela, com fundo de uma cor ou transparente
- Brilho, contraste, saturação, temperatura, nitidez e desfoque
- Setas, retângulos, textos e números em sequência, que continuam editáveis
- **Esconder uma área:** cobrir com uma cor, ou borrar. Os pixels são destruídos no arquivo salvo
- Desfazer e refazer, zoom, comparar com a original, colar uma imagem e copiar o resultado

Cada mudança é guardada na hora. Ao abrir o editor, as imagens editadas estão em **Continuar de onde parou**, mesmo que o arquivo tenha sido movido ou apagado.

> Para isso, a ferramenta guarda uma cópia da original, em que ainda se vê o que foi escondido. Ela fica só neste computador, até você apagar a edição na lista.

## Atalhos

| Atalho | O que faz |
|---|---|
| `Alt+1`, `Alt+2` | Conversor, editor |
| `Ctrl+O` | Adicionar imagens, ou abrir uma no editor |
| `Ctrl+Shift+O` | Adicionar uma pasta |
| `Ctrl+Enter` | Converter tudo |
| `Ctrl+V`, `Ctrl+C` | No editor, abrir o que foi copiado e copiar o resultado |
| `Ctrl+S` | Salvar |
| `Ctrl+Z`, `Ctrl+Shift+Z` ou `Ctrl+Y` | Desfazer, refazer |
| `V` `C` `S` `J` | Selecionar, cortar e girar, tamanho, ajustes |
| `A` `R` `T` `N` `E` | Seta, retângulo, texto, número, esconder |
| `Enter`, `Esc` | Aplicar o corte, desistir |
| Setas do teclado | Mover a marca ou o corte. Com `Shift`, de 10 em 10 |
| `Delete` | Apagar a marca |
| `+` `-` `0` `1` | Zoom, imagem inteira, 100% |
| `Ctrl` + roda do mouse | Zoom no lugar do mouse |
| Espaço, ou botão do meio, e arrastar | Mover a imagem na tela |

## Limites

- Conversor: até 5.000 imagens por vez, 268 megapixels e 500 MB cada uma. Editor: até 100 megapixels
- WebP aceita até 16.383 pixels em cada lado, e AVIF até 16.384
- Fotos em **HEIC**, o formato padrão do iPhone, ainda não abrem
- As cores são convertidas para sRGB. Fotos com cores além dele, como as de celulares novos, perdem um pouco da intensidade
- Uma animação só continua animada em WebP. Nos outros formatos, e no editor, vai o primeiro quadro. De um TIFF com páginas, vai a primeira
- No Ubuntu, abrir e gravar demora umas quatro vezes mais do que no Windows, e um SVG com textos é recusado. A versão rápida do `sharp` não funciona dentro do Electron no Linux, e a ferramenta usa a versão em WebAssembly
- "Manter os dados da foto" grava os campos mais usados, e não o bloco inteiro. Isso evita levar a miniatura embutida, que mostraria a foto antes da edição. Acentos nesses campos viram letras simples
- O tamanho dos arquivos do editor é medido antes de salvar, e pode levar alguns segundos em imagens grandes

## Pacote

9,1 MB no Windows e 4 MB no Ubuntu, quase tudo do [sharp](https://sharp.pixelplumbing.com), a biblioteca que lê e grava os formatos. Aberto, ocupa 22 MB. As licenças estão em [licenses](licenses/AVISOS.txt).

As decisões do projeto estão em [PLANO.md](PLANO.md). `node tools/image/e2e/package.mjs` testa o pacote real, depois de `npm run pack -- image`.
