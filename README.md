# Workstation

Uma workstation de ferramentas para Windows: um só programa, várias ferramentas, no mesmo espírito da suíte da Adobe. A primeira é o **IA Desktop**, que reúne o Claude Code e o Codex.

"Workstation" é um nome provisório. O instalador e a pasta de dados ainda se chamam IA Desktop, para não perder o que quem já usa tem guardado.

## Ferramentas

| Ferramenta | O que faz | Situação |
|---|---|---|
| [IA Desktop](docs/ia-desktop.md) | Claude Code e Codex trabalhando nos seus projetos, com editor, terminal e Git | Pronta |
| Designer Review | Revisão de telas e layouts, com comentários sobre a imagem | Em planejamento |
| Vídeo | Corte, edição e conversão de vídeos | Em planejamento |
| Imagem | Edição e conversão de imagens | Em planejamento |
| AI Compare | O mesmo pedido em vários modelos, com os resultados lado a lado | Em planejamento |
| AI Test Generator | Cenários de teste gerados a partir do seu projeto | Em planejamento |
| SVG e ícones | Criação de SVGs e de ícones nos tamanhos que cada sistema pede | Em planejamento |

O que cada uma vai precisar e a ordem sugerida estão em [Ferramentas](docs/ferramentas.md).

## Baixar e testar

1. Abra a página de [versões](https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases) e baixe o arquivo `portatil`, que roda sem instalar, ou o `instalador`. Não é preciso ter conta no GitHub.
2. Abra o programa. Ele não é assinado, então o Windows pode mostrar um aviso: **Mais informações → Executar assim mesmo**.

O build mais recente, ainda sem versão publicada, fica nos [builds aprovados da `main`](https://github.com/Xx-JadirJr-xX/Frontend-CLI/actions/workflows/build.yml?query=branch%3Amain+is%3Asuccess), em **Artifacts**. Esse download exige login.

As ferramentas de IA usam o Claude Code e o Codex já instalados e com login feito no terminal. O programa não faz login e não lê nem guarda credenciais. Não é um produto da Anthropic nem da OpenAI.

## Desenvolvimento

Requisitos: Windows 10 ou 11, Node 24, Git e pelo menos um dos CLIs instalado.

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências |
| `npm run dev` | Abre o programa com recarga automática |
| `npm run check` | Roda tipos, testes e build em paralelo |
| `npm run e2e` | Abre o programa compilado e testa a interface com CLIs simulados |
| `npm run test:live` | Testa com os CLIs reais nos modelos mais baratos. Consome tokens |
| `npm run dist` | Gera o instalador e a versão portátil em `release` |

## Documentação

- [Arquitetura](docs/arquitetura.md): as três partes do código e as regras entre elas
- [Criar uma ferramenta](docs/nova-ferramenta.md): passo a passo
- [Ferramentas](docs/ferramentas.md): o que falta decidir em cada uma e a ordem sugerida
- [IA Desktop](docs/ia-desktop.md): recursos, atalhos e limites
- [Testes](docs/testes.md): o que cada bateria cobre
- [Decisões](docs/decisoes.md): o que foi escolhido e por quê
- [Situação do projeto](docs/situacao.md): entregas, revisões e o que ainda não foi testado
