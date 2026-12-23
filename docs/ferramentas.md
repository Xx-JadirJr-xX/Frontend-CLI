# Ferramentas

O que se sabe de cada ferramenta e o que falta decidir. Nada aqui foi construído ainda, fora o [IA Desktop](ia-desktop.md).

## Ordem sugerida

Primeiro as que aproveitam o que já existe, depois as que pedem tecnologia nova:

1. **AI Compare**: usa a conexão com as IAs que já está na plataforma
2. **SVG e ícones**: SVG é texto, que as IAs atuais escrevem bem
3. **AI Test Generator**: usa os projetos e a leitura de arquivos do IA Desktop
4. **Designer Review**: as IAs já recebem imagens. Falta a tela de comentar sobre elas
5. **Imagem**: pede uma biblioteca de edição e conversão
6. **Vídeo**: a maior de todas, pelo tamanho dos arquivos e pelo tempo de processamento

## AI Compare

O mesmo pedido em vários modelos, com os resultados lado a lado.

- **Já existe:** iniciar conversas com o Claude Code e o Codex, escolher modelo e esforço, contar tokens.
- **A decidir:** comparar só respostas em texto, ou também o trabalho em arquivos, com uma cópia do projeto para cada modelo? Haverá uma nota, dada pelo usuário ou por outra IA?
- **Cuidado:** cada comparação gasta o limite de uso de todas as contas envolvidas. Outros modelos dependem de chave de API, com cobrança à parte.

## SVG e ícones

SVGs a partir de uma descrição, e ícones em todos os tamanhos.

- **Já existe:** a conexão com as IAs e a conversão de SVG em PNG usada no ícone do programa (`scripts/icon.mjs`).
- **A decidir:** quais formatos sair (`.ico` do Windows, conjunto para web, Android, iOS)? Editar o desenho na tela ou só pelo texto?
- **Cuidado:** um SVG pode carregar scripts. A prévia tem de ser isolada.

## AI Test Generator

Cenários de teste a partir do projeto.

- **Já existe:** ler e pesquisar o projeto, e as IAs trabalhando nele.
- **A decidir:** cenários em texto, para uma pessoa executar, ou testes automatizados em código? Quais formatos importam?
- **Vai subir para a plataforma:** a confiança em pastas e a leitura de projetos, que hoje são do IA Desktop.

## Designer Review

Revisão de telas e layouts, com comentários sobre a imagem.

- **Já existe:** enviar imagens às IAs, a prévia de sites com print.
- **A decidir:** quem revisa: a IA, uma pessoa, ou as duas? As telas vêm de imagens, de um site aberto na prévia ou do Figma?

## Imagem

Edição e conversão de imagens.

- **A decidir:** até onde vai a edição: cortar, redimensionar e ajustar cores, ou também camadas e texto? Haverá conversão em lote?
- **Precisa de:** uma biblioteca de imagens, escolhida pelos formatos, pelo tamanho no instalador e pela licença.
- **Cuidado:** o Claude Code e o Codex analisam imagens, mas nenhuma parte do programa hoje gera ou altera fotos com IA.

## Vídeo

Corte, edição e conversão de vídeos.

- **A decidir:** conversor primeiro, com a edição depois? É o caminho que entrega algo útil mais cedo.
- **Precisa de:** um conversor de vídeo. O FFmpeg é o candidato natural, mas a licença depende de como ele é compilado, e ele aumenta bastante o instalador.
- **Cuidado:** trabalhos longos precisam de progresso, cancelamento e continuidade com a ferramenta fechada.
