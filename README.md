# Dev Workstation

A estação de trabalho do desenvolvedor, para Windows. Você instala um programa, e ele baixa, atualiza e abre as ferramentas que você escolher, no mesmo espírito da suíte da Adobe. Cada ferramenta é um aplicativo separado.

| Ferramenta | O que faz | Situação |
|---|---|---|
| [IA Desktop](tools/ia-desktop/README.md) | Claude Code e Codex trabalhando nos seus projetos, com editor, terminal e Git | Pronta |
| [Designer Review](tools/designer-review/README.md) | Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente | Primeira versão |
| [Vídeo](tools/video/README.md) | Corte, edição e conversão de vídeos | Primeira versão |
| [Imagem](tools/image/README.md) | Edição e conversão de imagens | Primeira versão |
| [AI Compare](tools/ai-compare/README.md) | O mesmo pedido em vários modelos, com os resultados lado a lado | Primeira versão |
| [AI Test Generator](tools/ai-test-generator/README.md) | Cenários de teste gerados a partir do seu projeto | Primeira versão |
| [SVG e ícones](tools/svg-icons/README.md) | Criação de SVGs e de ícones nos tamanhos que cada sistema pede | Primeira versão |

> A partir da 0.3.0 o programa é a central, e cada ferramenta é baixada por ela. A 0.2.0 trazia só o IA Desktop, embutido.

## Baixar e testar

1. Abra a página de [versões](https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases) e baixe o arquivo `portatil`, que roda sem instalar, ou o `instalador`. Não é preciso ter conta no GitHub.
2. Abra o programa. Ele não é assinado, então o Windows pode mostrar um aviso: **Mais informações → Executar assim mesmo**.
3. Na central, clique em **Baixar** na ferramenta que quiser usar.

O build mais recente, ainda sem versão publicada, fica nos [builds aprovados da `main`](https://github.com/Xx-JadirJr-xX/Frontend-CLI/actions/workflows/build.yml?query=branch%3Amain+is%3Asuccess), em **Artifacts**. Esse download exige login.

As ferramentas de IA usam o Claude Code e o Codex já instalados e com login feito no terminal. O programa não faz login e não lê nem guarda credenciais. Em **Ambiente**, você pode conectar os dois às ferramentas daqui, para que eles as usem sozinhos no terminal e no IA Desktop. Não é um produto da Anthropic nem da OpenAI.

## Desenvolvimento

Requisitos: Windows 10 ou 11, Node 24, Git e pelo menos um dos CLIs instalado.

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências |
| `npm run dev` | Abre a workstation. Com `-- ai-compare`, abre só a ferramenta |
| `npm run check` | Tipos, testes e build de tudo, ou só do que for citado |
| `npm run e2e` | Abre os programas compilados e testa a interface com CLIs simulados |
| `npm run pack` | Cria os pacotes das ferramentas em `release/tools` |
| `npm run new-tool` | Começa uma ferramenta nova |
| `npm run test:live` | Testa com os CLIs reais nos modelos mais baratos. Consome tokens |
| `npm run dist` | Gera o instalador e a versão portátil da workstation em `release` |

Na workstation aberta por `npm run dev`, as ferramentas já compiladas neste computador aparecem como instaladas.

## Documentação

- [Arquitetura](docs/arquitetura.md): como as ferramentas são baixadas e abertas, e as regras do código
- [Criar uma ferramenta](docs/nova-ferramenta.md): do começo à publicação
- [Ferramentas](docs/ferramentas.md): a situação e o plano de cada uma
- [Testes](docs/testes.md): o que cada bateria cobre
- [Decisões](docs/decisoes.md): o que foi escolhido e por quê
- [Situação do projeto](docs/situacao.md): entregas, revisões e o que ainda não foi testado
