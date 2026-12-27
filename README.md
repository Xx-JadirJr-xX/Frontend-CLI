# Dev Workstation

A estação de trabalho do desenvolvedor, para Windows e Ubuntu. Você instala um programa, e as oito ferramentas vêm com ele, prontas para abrir. Cada uma tem a própria janela e o próprio processo.

| Ferramenta | O que faz | Situação |
|---|---|---|
| [IA Desktop](tools/ia-desktop/README.md) | Claude Code e Codex trabalhando nos seus projetos, com editor, terminal e Git | Pronta |
| [Designer Review](tools/designer-review/README.md) | Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente. Também revisa pull requests | Primeira versão |
| [Revisor de PR](tools/pr-reviewer/README.md) | Lê a mudança, compila e testa o aplicativo na tela, e diz se a PR pode entrar | Primeira versão |
| [Vídeo](tools/video/README.md) | Corte, edição e conversão de vídeos | Primeira versão |
| [Imagem](tools/image/README.md) | Edição e conversão de imagens | Primeira versão |
| [AI Compare](tools/ai-compare/README.md) | O mesmo pedido em vários modelos, com os resultados lado a lado | Primeira versão |
| [AI Test Generator](tools/ai-test-generator/README.md) | Cenários de teste gerados a partir do seu projeto | Primeira versão |
| [SVG e ícones](tools/svg-icons/README.md) | Criação de SVGs e de ícones nos tamanhos que cada sistema pede | Primeira versão |

> Até a 0.4.0, cada ferramenta era baixada pela central. A partir da 0.5.0 todas vêm juntas, e a central remove o que as versões anteriores baixaram. O que você fez nas ferramentas continua.

## Baixar e testar

1. Abra a página de [versões](https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases) e baixe o arquivo do seu sistema. Não é preciso ter conta no GitHub.
   - **Windows 10 ou 11**: o `portatil`, que roda sem instalar, ou o `instalador`
   - **Ubuntu 22.04 ou mais novo**, em computadores com processador Intel ou AMD de 64 bits: o `ubuntu.deb`, a partir da 0.5.0
2. Abra o programa.
   - No Windows ele não é assinado, então pode aparecer um aviso: **Mais informações → Executar assim mesmo**.
   - No Ubuntu, instale pelo terminal, na pasta do arquivo: `sudo apt install ./Dev-Workstation-*-ubuntu.deb`. O `apt` traz junto o FFmpeg e o Git, se faltarem. Depois, o programa aparece no menu de aplicativos.
3. Na central, clique em **Abrir** na ferramenta que quiser usar.

Para atualizar, baixe a versão nova nessa mesma página. O programa não procura atualizações sozinho. A versão portátil guarda uma cópia de si, de cerca de 630 MB, para as ferramentas continuarem abertas quando a central fecha.

### O que muda no Ubuntu

- A Designer Review compara sites. Comparar um **programa** do computador só funciona no Windows.
- A Vídeo usa o FFmpeg do sistema. No Windows, ele vem junto.
- Não há versão que rode sem instalar. Desde o Ubuntu 24.04, um programa só copiado para uma pasta perde a proteção que isola as páginas, e é o pacote que a autoriza.
- Com o Wayland, o atalho para abrir o IA Desktop de qualquer programa pode não funcionar. A tela de configurações avisa.

O build mais recente, ainda sem versão publicada, fica nos [builds aprovados da `main`](https://github.com/Xx-JadirJr-xX/Frontend-CLI/actions/workflows/build.yml?query=branch%3Amain+is%3Asuccess), em **Artifacts**. Esse download exige login.

As ferramentas de IA usam o Claude Code e o Codex já instalados e com login feito no terminal. O programa não faz login e não lê nem guarda credenciais. Em **Ambiente**, você pode conectar os dois às ferramentas daqui, para que eles as usem sozinhos no terminal e no IA Desktop. Não é um produto da Anthropic nem da OpenAI.

## Desenvolvimento

Requisitos: Windows 10 ou 11, ou Ubuntu 22.04 ou mais novo, com Node 24, Git e pelo menos um dos CLIs instalado. No Ubuntu, também `ffmpeg`, `build-essential` e `python3`, para compilar o terminal.

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências |
| `npm run dev` | Abre a workstation. Com `-- ai-compare`, abre só a ferramenta |
| `npm run check` | Tipos, testes e build de tudo, ou só do que for citado |
| `npm run e2e` | Abre os programas compilados e testa a interface com CLIs simulados |
| `npm run pack` | Junta em `release/bundled` o que cada ferramenta precisa para rodar, para o sistema em que roda |
| `npm run new-tool` | Começa uma ferramenta nova |
| `npm run test:live` | Testa com os CLIs reais nos modelos mais baratos. Consome tokens |
| `npm run dist` | Gera em `release` o programa completo, com as ferramentas: o instalador e a versão portátil no Windows, o `.deb` no Ubuntu |

A workstation aberta por `npm run dev` abre as ferramentas compiladas neste computador. Antes da primeira vez, rode `npm run build`.

## Documentação

- [Arquitetura](docs/arquitetura.md): como as ferramentas vão no programa e são abertas, e as regras do código
- [Criar uma ferramenta](docs/nova-ferramenta.md): do começo à publicação
- [Ferramentas](docs/ferramentas.md): a situação e o plano de cada uma
- [Testes](docs/testes.md): o que cada bateria cobre
- [Decisões](docs/decisoes.md): o que foi escolhido e por quê
- [Situação do projeto](docs/situacao.md): entregas, revisões e o que ainda não foi testado
- [Roadmap](docs/roadmap.md): as próximas etapas e quando cada uma está pronta
- [Transferência](docs/transferencia.md): o roteiro para um agente de IA levar o projeto para o GitHub corporativo
