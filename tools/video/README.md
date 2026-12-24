# Vídeo

Converte e edita vídeos. Tudo acontece no computador do usuário: nada é enviado, e as originais nunca são alteradas.

## Recursos

### Converter

- **Vários arquivos em fila**, escolhidos ou arrastados, com progresso, tempo restante, pausa, cancelamento e nova tentativa
- **Destinos prontos**: para o WhatsApp, para a web, menor arquivo, só o áudio e GIF
- **Do meu jeito**: MP4, MOV, MKV, WebM, GIF, MP3, M4A ou WAV, com codificação, resolução, quadros por segundo, qualidade e tamanho máximo
- **Placa de vídeo** da NVIDIA, da Intel ou da AMD quando houver. Se ela falhar, o processador faz no lugar dela, e a tela diz
- **Vídeos HDR** saem com cores comuns, sem ficar desbotados, e os do celular saem na posição certa

### Editar

- **Linha do tempo** com vários vídeos em sequência: dividir, aparar as pontas, apagar, duplicar e reordenar arrastando
- **Cada trecho** com velocidade de 0,25× a 4×, volume até 200%, sem som, giro e recorte
- **Textos** por cima, com letra, cor, tamanho e lugar, também arrastando sobre a imagem
- **Uma trilha de áudio**, somada ao som dos trechos ou no lugar dele
- **Prévia** que passa de um trecho para o outro sem parar. O que o programa não toca, como H.265, AVI e ProRes, ganha uma cópia leve
- **Desfazer e refazer**, até 200 passos enquanto o projeto está aberto
- **O projeto se salva sozinho** e guarda só os cortes. Se um vídeo mudar de lugar, a ferramenta pergunta onde ele está e acha os outros da mesma pasta
- **Exportação** em MP4, MOV ou WebM, na mesma fila do conversor. Dá para continuar editando

### Cuidados

- Um vídeo só recebe o nome final quando está pronto, e nunca o de um arquivo que já existe: o seguinte vira `nome (2)`.
- Antes de começar, a ferramenta confere o espaço no disco.
- Sair com trabalho na fila pergunta antes. Cancelar, sair e até uma queda não deixam o FFmpeg rodando. O que uma queda deixar pela metade é apagado na próxima abertura.

## Atalhos

| Atalho | O que faz |
|---|---|
| `Ctrl+1`, `Ctrl+2` | Converter, editar |
| `Ctrl+O` | Adicionar vídeos |
| `Ctrl+N` | Novo projeto |
| `Ctrl+Shift+P` | Todos os comandos |
| `Ctrl+Shift+H` | Abrir a Dev Workstation |

No editor, quando nada está sendo digitado:

| Atalho | O que faz |
|---|---|
| `Espaço` | Tocar ou pausar |
| `←`, `→` | Um quadro para trás, para a frente. Com `Shift`, um segundo |
| `Home`, `End` | Começo e fim |
| `S` | Dividir no cursor |
| `[`, `]` | Começar ou terminar o trecho no cursor |
| `Delete` | Apagar o que está selecionado |
| `D` | Duplicar o trecho |
| `Alt+←`, `Alt+→` | Levar o trecho para antes, para depois |
| `R`, `Shift+R` | Girar para a direita, para a esquerda |
| `C` | Recortar a imagem |
| `M` | Silenciar o trecho |
| `T` | Adicionar um texto |
| `Esc` | Não selecionar nada |
| `Ctrl+Z`, `Ctrl+Y` | Desfazer, refazer |
| `Ctrl+roda do mouse` | Zoom da linha do tempo |

## Limites conhecidos

- O editor tem uma sequência de vídeos e uma trilha de áudio. Não há transições, legendas nem vídeos lado a lado.
- Um projeto usa 24, 25, 30, 50 ou 60 quadros por segundo. Um vídeo de 29,97 vira 30.
- Um projeto tem até 500 trechos e 100 textos.
- Os textos ficam presos ao tempo do vídeo, e não ao trecho. Apagar um trecho antes deles não os muda de lugar.
- De cada arquivo são usadas a primeira imagem e o primeiro som. Legendas, capítulos e outros idiomas não passam para o resultado.
- As informações gravadas pela câmera, como a data e às vezes o local, passam na conversão. No vídeo exportado pelo editor, não.
- Com um tamanho máximo, a placa de vídeo só é usada se o vídeo couber com folga. Acertar o tamanho exige duas passagens, que o processador faz.
- Um vídeo muito longo para o tamanho escolhido perde resolução. Se nem assim couber, a ferramenta diz qual é o mínimo.
- As cópias leves da prévia ocupam até 5 GB. Acima disso, as usadas há mais tempo são apagadas, menos as do projeto aberto.
- A pausa segura a memória do trabalho que parou. Ela não continua depois de fechar a ferramenta, e a fila também não.

## FFmpeg

No Ubuntu, a ferramenta usa o FFmpeg do sistema, que o pacote da Dev Workstation instala. Se ele faltar, ela diz o comando: `sudo apt install ffmpeg`. O pacote da ferramenta fica com poucos MB. O resto desta parte é sobre o Windows.

A ferramenta traz o [FFmpeg](https://ffmpeg.org) 9.1, na compilação "essentials" do [gyan.dev](https://www.gyan.dev/ffmpeg/builds/), sem alterações. Ele é distribuído sob a **GNU GPL, versão 3**, e roda como um programa separado. A pasta `ffmpeg` do pacote leva o texto da licença, as versões das bibliotecas e os endereços do código-fonte. Por que essa compilação: [PLANO.md](PLANO.md#qual-ffmpeg-distribuir).

O pacote tem **83 MB** e ocupa cerca de 225 MB depois de instalado. Quase tudo é o FFmpeg.

## Desenvolver

O FFmpeg não está no Git. `npm install` nesta pasta o baixa (119 MB), confere o SHA-256 e o põe em `ffmpeg`. O build faz o mesmo se ele faltar. Uma cópia do código-fonte fica [guardada aqui](https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases/tag/ffmpeg-9.1-codigo-fonte). Para trocar de versão, publique a cópia nova e mude a versão, o tamanho e o SHA-256 em `scripts/ffmpeg.mjs`, e o endereço do código ao lado.

| Pasta | O que tem |
|---|---|
| `src/shared` | O projeto, as contas da linha do tempo e do quadro, as escolhas de conversão |
| `src/main/ffmpeg` | Rodar, pausar e encerrar o FFmpeg, ler arquivos, escolher o codificador |
| `src/main/convert`, `src/main/export` | De escolhas e projetos para argumentos do FFmpeg |
| `src/main/jobs` | A fila, as pastas parciais e o espaço em disco |
| `src/main/media` | Os arquivos escolhidos, o protocolo que os entrega à página e as cópias leves |
| `src/renderer/editor` | O editor. `player.ts` é a prévia |

`e2e/package.mjs` testa o pacote de verdade, depois de `npm run build -- workstation` e `npm run pack -- video`. Ele não roda junto dos outros.
