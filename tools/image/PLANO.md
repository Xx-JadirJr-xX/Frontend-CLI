# Imagem: plano

Editor e conversor de imagens. Tudo no computador do usuário, sem enviar nada para fora.

## Primeira versão

### Conversor
1. Vários arquivos ou pastas de uma vez, por botão ou arrastando.
2. Entrada: PNG, JPEG, WebP, GIF, AVIF, BMP, TIFF, SVG e ICO. Saída: PNG, JPEG, WebP e AVIF.
3. Qualidade, tamanho máximo, manter ou tirar os dados da foto (local, câmera), nome dos arquivos e pasta de destino.
4. Antes de converter, uma prévia lado a lado com o tamanho de cada versão. Depois, quanto diminuiu.

### Editor
1. Cortar (livre ou em proporções), girar, espelhar, redimensionar e mudar o tamanho da tela.
2. Brilho, contraste, saturação, temperatura, nitidez e desfoque, sempre com a original preservada.
3. Marcar: setas, retângulos, texto, numeração, e borrar ou cobrir uma área.
4. Desfazer e refazer sem limite prático, zoom, comparar com a original e guardar as edições para continuar depois.
5. Abrir da área de transferência e copiar o resultado.

## Segunda versão

Camadas, remover o fundo, receitas para aplicar a mesma edição em várias imagens.

## Como fazer

- As edições são uma lista de operações sobre a original, e não pixels gravados por cima. Assim desfazer é simples e a imagem não perde qualidade a cada passo.
- Para ler, transformar e gravar: avaliar o `sharp`, que é nativo, contra o que o Chromium já sabe fazer. Pesar formatos, velocidade, tamanho do pacote e licença, e anotar a escolha. Uma biblioteca nativa vai em `external` no `package.json` da ferramenta.
- A mesma função que desenha a prévia gera o arquivo final, para um ser igual ao outro.
- Arquivos chegam por janela do sistema ou arrastados. A página recebe identificadores, nunca caminhos livres. Veja `Attachments`, na plataforma.

## Cuidados

- **Nunca gravar por cima da original** sem o usuário pedir.
- Borrar para esconder um dado precisa destruir os pixels no arquivo final. Cobrir ou borrar forte o bastante para não ser desfeito, e tirar as miniaturas embutidas.
- Respeitar a rotação que a câmera grava na foto e o perfil de cor.
- Imagens enormes ou corrompidas não derrubam a ferramenta: limite de pixels e erro por arquivo.

## Pronta quando

- Um lote com um arquivo corrompido no meio converte os outros e aponta o que falhou
- O arquivo salvo é igual à prévia, comparado em pixels nos testes
- Os dados da foto somem quando pedido, conferido no arquivo
