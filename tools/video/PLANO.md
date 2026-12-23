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

Várias trilhas, transições, legendas automáticas, gravação de tela, forma de onda do som, AV1.

## Decisões

### Qual FFmpeg distribuir

**A compilação "essentials" 9.1 do gyan.dev, sob a GPL versão 3.** Comparadas em 23/12/2026, já sem o `ffplay` e comprimidas como no pacote:

| Compilação | Licença | H.264 pelo processador | Soma ao pacote | O arquivo fica no ar? |
|---|---|---|---|---|
| gyan.dev 9.1 essentials | GPLv3 | x264 | 78 MB | Sim, uma versão numerada |
| gyan.dev 9.1 full-shared | GPLv3 | x264 | 94 MB | Sim |
| BtbN 9.1 gpl-shared | GPLv3 | x264 | 78 MB | No máximo 2 anos |
| BtbN 9.1 lgpl-shared | LGPLv3 | só OpenH264 ou o do Windows | 69 MB | No máximo 2 anos |

- **GPL, e não LGPL.** H.264 é o formato que toda tela abre, e quem não tem placa de vídeo depende do processador. O x264 é a melhor opção para isso e só existe na GPL: ele tem qualidade constante e duas passagens, que é o que acerta o tamanho final. A alternativa do Windows (`h264_mf`) muda de um computador para outro. A LGPL economizaria 9 MB e tiraria o x264 e o x265.
- **A GPL do FFmpeg não alcança o código da ferramenta.** Ele roda como programa separado, chamado por argumentos e lido por um canal de texto. A FSF descreve esse caso como [programas separados distribuídos juntos](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation). O que a GPL pede é acompanhar a licença e dizer onde está o código: a pasta `ffmpeg` do pacote leva `LICENSE.txt`, `README.txt`, com as bibliotecas e as versões, e `LEIA-ME.txt`, com os endereços. O código pode [estar em outro servidor](https://www.gnu.org/licenses/gpl-faq.html#SourceAndBinaryOnDifferentSites), desde que continue no ar enquanto o pacote for oferecido.
- **gyan.dev, e não BtbN.** Os dois são [indicados pelo próprio FFmpeg](https://ffmpeg.org/download.html#build-windows). O gyan.dev publica [versões numeradas no GitHub](https://github.com/GyanD/codexffmpeg/releases), que continuam lá desde a 4. O BtbN [apaga as compilações diárias em 14 dias e as mensais em 2 anos](https://github.com/BtbN/FFmpeg-Builds#release-retention-policy), e um build antigo da ferramenta deixaria de funcionar.
- **Patentes.** H.264, H.265 e AAC têm patentes em alguns países. O FFmpeg [avisa que não dá garantia sobre isso](https://ffmpeg.org/legal.html). Para uso interno e gratuito o risco é baixo. Antes de vender o programa, vale consultar um advogado.

Uma cópia do código-fonte do FFmpeg e das bibliotecas que ele traz fica em [uma versão à parte](https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases/tag/ffmpeg-9.1-codigo-fonte), para não depender dos outros endereços. Trocar o FFmpeg pede uma cópia nova.

**Como chega ao pacote:** `scripts/ffmpeg.mjs` baixa a versão fixa, confere o SHA-256 e preenche a pasta `ffmpeg`, fora do Git. Ele roda sozinho no `npm install` da ferramenta e antes de cada build. Sem o FFmpeg o build para com uma mensagem clara.

### Pausar é suspender o processo

O FFmpeg não tem um comando de pausa, e o Node não consegue suspender um processo no Windows. A ferramenta chama `NtSuspendProcess` e `NtResumeProcess`, que o Windows tem desde o XP, pela biblioteca [koffi](https://koffi.dev) (MIT, 1,5 MB). Assim a pausa libera o processador na hora e continua do mesmo ponto. Se a biblioteca não carregar, o resto funciona e a pausa vale a partir do próximo vídeo.

### Uma pasta parcial por trabalho

Tudo o que um trabalho escreve fica em uma pasta `.parcial-xxxxxxxx` ao lado do destino. O arquivo pronto é movido de lá no fim, para um nome que ainda não existe. Estar no mesmo disco faz a mudança ser imediata, e a conta de espaço livre é uma só. As pastas em uso ficam anotadas, e as que uma queda deixar são apagadas ao abrir de novo.

### O editor exporta trecho por trecho

Cada trecho vira um vídeo provisório, com um número exato de quadros, e o som correspondente em PCM, com um número exato de amostras. No fim eles são unidos sem recomprimir a imagem.

- Um comando único para tudo abriria um decodificador por trecho, e um projeto com cem trechos esgotaria a memória.
- Contas em quadros inteiros impedem que o som se afaste da imagem ao longo de muitos cortes. Por isso os projetos usam 24, 25, 30, 50 ou 60 quadros por segundo.

### O texto é desenhado pela página

A mesma função desenha o texto na prévia e na imagem que o FFmpeg põe por cima do vídeo. O resultado é igual ao que se viu, com qualquer fonte e emoji, e o texto nunca entra em um comando do FFmpeg.

### A prévia usa dois `<video>`

Um toca, e o outro já espera parado no começo do próximo trecho. Dois trechos seguidos do mesmo arquivo continuam no mesmo elemento, sem emenda. O que o Chromium não toca, como HEVC, AVI e ProRes, ganha uma cópia leve em um cache com limite de tamanho.

### O destino do WhatsApp

720p e até 64 MB. A [central de ajuda](https://faq.whatsapp.com/823886715479103/) fala em 64 MB nas conexões lentas e 100 MB nas rápidas. Os 16 MB que ainda se leem por aí são de antes.

### A página só conhece números de identificação

Os caminhos ficam no processo principal. A página recebe um identificador para cada arquivo que o usuário escolheu ou arrastou, e o protocolo `midia:` só entrega esses.

## Como fazer

- Sempre por lista de argumentos, nunca por texto de linha de comando. Nomes de arquivo com espaço, acento, aspas ou começando com hífen são casos de teste.
- O projeto é uma lista de trechos. Funções puras transformam essa lista nos argumentos do FFmpeg, e são elas que os testes conferem.
- Vídeos HDR são convertidos para cores comuns. Sem isso ficariam desbotados.

## Cuidados

- Fechar com trabalho em andamento pergunta antes. Ao sair, nenhum FFmpeg fica rodando, nem se a ferramenta for encerrada à força.
- Gravar em um arquivo temporário e renomear no fim. Um cancelamento não deixa um vídeo pela metade com nome de pronto.
- Conferir o espaço em disco antes de começar.
- Nunca gravar por cima da original.

## Pronta quando

- Vídeos curtos, gerados nos próprios testes, são convertidos e editados, com duração e resolução conferidas pelo FFprobe
- Cancelar e fechar não deixam processos nem arquivos pela metade
- O pacote traz a licença do FFmpeg e o tamanho dele está anotado
