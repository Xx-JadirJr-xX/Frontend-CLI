# SVG e ícones

Cria SVGs a partir de uma descrição ou de uma imagem, e transforma qualquer SVG em ícones prontos para Windows, web, Android e iOS. Para criar e para mudar em palavras, usa o Claude Code ou o Codex já instalados e com login feito pelo usuário. O resto funciona sem IA.

## Recursos

- **Criar** de 1 a 4 variações, em traço, preenchido, duas cores ou ilustração, com a grade e as cores escolhidas. Cada uma aparece assim que fica pronta
- **Referência:** uma imagem para a IA redesenhar, ou outro desenho da biblioteca para seguir o estilo
- **Mudar em palavras**, como "mais fino" ou "sem a sombra"
- **Mudar à mão:** cada cor, a espessura e as pontas das linhas, e o código, com a linha do erro marcada
- **Desfazer e refazer** até 60 passos, que continuam lá depois de fechar o programa
- **Importar** `.svg` e `.svgz`: pelo botão, soltando na janela ou colando o código. Scripts, eventos, HTML, animações e endereços de fora são tirados, e a tela diz o que saiu
- **Limpar** o que não faz diferença e arredondar os números, com o tamanho antes e depois
- **Ver** nos tamanhos reais, de 16 a 64, em fundo claro e escuro
- **Biblioteca** com busca pelo nome e pelo pedido. Tudo se salva sozinho

## Exportar

| Formato | O que sai |
|---|---|
| SVG | O desenho formatado, sem nada de fora |
| React | Um componente com `size` e todas as propriedades de um `<svg>`, em TypeScript ou JavaScript |
| PNG | De 1 a 4096 pixels, com ou sem fundo |
| Windows | `icon.ico` com 16, 24, 32, 48, 64, 128 e 256 |
| Web | `favicon.ico`, `icon.svg`, `apple-touch-icon.png`, PNG de 192 e 512, o mascarável, `site.webmanifest` e o trecho do `<head>` |
| Android | `mipmap` nas 5 densidades, o ícone adaptável e o de 512 da Google Play |
| iOS | `AppIcon.appiconset` com 1024, sem canal de transparência |

Os conjuntos vão para uma pasta nova, que nunca substitui outra. Cada um traz um `LEIA-ME.txt` que diz onde colocar os arquivos.

## Atalhos

| Atalho | O que faz |
|---|---|
| `Ctrl+N` | Novo desenho |
| `Ctrl+K` | Biblioteca, na busca |
| `Ctrl+O` | Importar |
| `Ctrl+V` | Importar o SVG ou usar a imagem que foi copiada |
| `Ctrl+Enter` | Criar, ou mudar o que foi pedido |
| `Ctrl+1`, `Ctrl+2`, `Ctrl+3` | Ajustar, código e exportar |
| `Ctrl+Z`, `Ctrl+Shift+Z` ou `Ctrl+Y` | Desfazer e refazer no desenho. No editor de código, valem para o que foi digitado |
| `Ctrl+Shift+P` | Todos os comandos |
| `Ctrl+Shift+H` | Abrir a Dev Workstation |

## Limites conhecidos

- Um desenho tem até 1 MB e 20 mil elementos. A ferramenta é para ícones e ilustrações simples.
- Comentários do código não fazem parte do desenho. Eles somem quando algo muda por fora do editor.
- Das folhas de estilo dentro do SVG, valem as regras por elemento, classe e id. As outras são ignoradas, e a tela avisa.
- Textos usam as fontes de quem abre o desenho. Para ficar igual em todo lugar, converta o texto em traçado antes de importar.
- No Android, o ícone monocromático dos temas não é criado. No iOS, as versões escura e tingida também não.
- A imagem de referência não fica guardada com o pedido. Ao usá-lo de novo, ela precisa ser adicionada outra vez.
- Só o Codex real foi testado. O Claude foi testado nas outras ferramentas com um CLI simulado, e aqui usa a mesma conexão.

## Para quem altera

- `src/shared/svg/read.ts` é o filtro por onde passa todo desenho, e `allowed.ts` é a lista do que é permitido. O que não está na lista não passa. Uma mudança ali precisa de um teste em `tests/read.test.ts`.
- O plano, com o motivo de cada decisão, está em [PLANO.md](PLANO.md).
- `npx vitest run --config tools/svg-icons/vitest.live.config.ts` conversa com o Codex real, no modelo mais barato.

O pacote tem 1,6 MB.
