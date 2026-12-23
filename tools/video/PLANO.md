# Vídeo: plano

Editor e conversor de vídeos, no computador do usuário. O conversor vem primeiro, porque já resolve um problema sozinho e testa toda a base do editor.

## Primeira versão

### Conversor
1. Vários arquivos, em fila, com progresso, tempo restante, pausa e cancelamento.
2. Destinos prontos ("para o WhatsApp", "para a web", "só o áudio", "GIF") e ajustes manuais de formato, resolução, quadros por segundo, qualidade e tamanho final.
3. Placa de vídeo quando houver, com volta automática ao processador se falhar.

### Editor simples
1. Uma linha do tempo com vários trechos em sequência: cortar, dividir, apagar, reordenar e unir.
2. Velocidade, volume, silenciar, girar, recortar e texto por cima.
3. Trocar ou somar uma trilha de áudio.
4. Prévia fluida, atalhos de teclado, desfazer e refazer.
5. Projeto salvo sozinho, sem copiar os vídeos. Se um arquivo sumir, a ferramenta pergunta onde ele está.

## Segunda versão

Várias trilhas, transições, legendas automáticas, gravação de tela.

## Como fazer

- **FFmpeg e FFprobe** fazem o trabalho pesado, em um processo separado. Antes de tudo, decidir qual compilação usar:
  - A licença muda conforme as partes incluídas (LGPL ou GPL). Escolher uma que possa ser distribuída junto, com o texto da licença e o endereço do código. Anotar a decisão no README da ferramenta.
  - Ele não entra no Git. Um script baixa uma versão fixa de uma fonte confiável, confere o SHA-256 e coloca em uma pasta que vai no pacote pelo campo `files` do `package.json`.
- Sempre por lista de argumentos, nunca por texto de linha de comando. Nomes de arquivo com espaço, acento, aspas ou começando com hífen são casos de teste.
- O projeto é uma lista de trechos. Uma função pura transforma essa lista nos argumentos do FFmpeg, e é ela que os testes conferem.
- A prévia usa o `<video>` do Chromium. O que ele não toca ganha uma versão leve temporária.
- A página pede os vídeos por um protocolo próprio da ferramenta, que só entrega os arquivos escolhidos e aceita leitura por partes.

## Cuidados

- Fechar com trabalho em andamento pergunta antes. Ao sair, nenhum FFmpeg fica rodando.
- Gravar em um arquivo temporário e renomear no fim. Um cancelamento não deixa um vídeo pela metade com nome de pronto.
- Conferir o espaço em disco antes de começar.
- Nunca gravar por cima da original.

## Pronta quando

- Vídeos curtos, gerados nos próprios testes, são convertidos e editados, com duração e resolução conferidas pelo FFprobe
- Cancelar e fechar não deixam processos nem arquivos pela metade
- O pacote traz a licença do FFmpeg e o tamanho dele está anotado
