# Arquitetura

A Dev Workstation funciona como uma central: o usuário a abre, e ela baixa, atualiza e abre as ferramentas. Cada ferramenta é um **aplicativo separado**, com processo, janela, dados, versão e pacote próprios.

```
platform/            o que todas usam: modelos, dados comuns, conexão com as IAs, componentes
workstation/         o programa que o usuário instala
tools/<ferramenta>/  uma pasta para cada ferramenta, com tudo que é só dela
```

## Como uma ferramenta chega ao usuário

1. A workstation lê o **catálogo**, um arquivo publicado neste repositório com as versões disponíveis.
2. O usuário escolhe baixar. O pacote é um `.zip` de poucos MB, conferido pelo tamanho e pelo SHA-256.
3. Ele é extraído em uma pasta provisória, que só recebe o nome da versão quando está completa.
4. Ao abrir, a workstation inicia **outro processo**, que carrega a ferramenta.

O pacote não traz um Electron próprio, que tem mais de 100 MB. O executável da workstation serve de motor para todas: `Dev Workstation.exe --tool=ia-desktop`. A partir daí, quem manda é o código da ferramenta. Vantagens: downloads pequenos, um programa só para o TI liberar, e uma ferramenta que trava não derruba as outras nem a workstation.

A versão portátil se extrai a cada abertura em uma pasta temporária só dela, apagada quando ela fecha. Ela é um zip, 48 MB maior do que em 7z, porque assim abre em cerca de 5 segundos em vez de 15 a 25. Por isso ela guarda uma cópia de si em `runtime`, na primeira ferramenta baixada, e é essa cópia que abre as ferramentas.

## Windows e Ubuntu

O código é um só, e o que muda entre os sistemas está em poucos lugares:

| O quê | Windows | Ubuntu |
|---|---|---|
| Programa | Instalador e versão portátil | Pacote `.deb` |
| Catálogo | `catalog.json` | `catalog-linux.json` |
| Pacote de uma ferramenta | `<ferramenta>-<versão>.zip` | `<ferramenta>-<versão>-linux.zip` |
| Porta dos agentes | Pipe com nome | Arquivo na pasta da sessão (`XDG_RUNTIME_DIR`) |
| O que os CLIs executam | `agent\link.cmd` | `agent/link` |
| Encerrar um processo e os filhos | `taskkill` e jobs | A árvore em `/proc` |

Cada sistema tem o próprio catálogo porque um pacote leva bibliotecas compiladas para um deles, e porque as workstations de antes do Ubuntu oferecem tudo o que houver no `catalog.json`. O que uma ferramenta só leva em um sistema fica em `only`, no `package.json` dela.

No Ubuntu, um programa aberto pelo menu não passa pelos arquivos do terminal, onde o nvm e o npm registram as pastas dos CLIs. Por isso a workstation pergunta o `PATH` ao terminal do usuário uma vez, ao abrir (`platform/main/app/shell-path.ts`).

O `.deb` é feito no Ubuntu 22.04, para abrir também nos mais novos. Não há AppImage: desde o Ubuntu 24.04 o Chromium só consegue isolar as páginas em programas com um perfil do AppArmor, que é o pacote que instala. Sem isso, seria preciso desligar a proteção.

## O motor

O custo de usar a workstation como motor é uma dependência: um pacote feito para o Electron 45 só abre em uma workstation com o Electron 45. Esse número é o `RUNTIME`, em `platform/shared/package.ts`. O catálogo guarda pacotes de todos os motores, e cada workstation só oferece os que consegue abrir.

## Regras do código

1. `platform` não conhece a workstation nem as ferramentas.
2. Um aplicativo só usa a `platform` e a si mesmo. Uma ferramenta nunca importa outra.
3. A página (`renderer`) e o processo principal (`main`) só se encontram em `shared`.
4. Cada ferramenta tem os próprios `package.json`, testes, roteiros, ícone e documentação.

`tests/architecture.test.ts` confere as quatro. Nos imports, `@platform/` é a plataforma e `@tool/` é o próprio aplicativo.

| Pasta de um aplicativo | O que roda ali |
|---|---|
| `src/main` | Node, com acesso ao computador |
| `src/preload` | A ponte entre os dois lados |
| `src/renderer` | A página em React, isolada e sem Node |
| `src/shared` | Tipos, contratos e funções puras dos dois lados |

## O que é comum

| Onde | O quê |
|---|---|
| `platform/main/app` | `runApp`: janela, uma instância só, configurações, atalho, bandeja e saída sem deixar processos |
| `platform/main/providers`, `agents.ts` | O Claude Code e o Codex pela mesma interface |
| `platform/main/ask.ts` | Uma pergunta e a resposta, para ferramentas que não precisam de uma conversa |
| `platform/main/app/agent-door.ts` | A porta por onde um agente usa uma ferramenta aberta |
| `platform/main/folders.ts` | As pastas em que o usuário confia. Confiar em uma ferramenta vale para todas |
| `platform/main/settings.ts` | As configurações, em um arquivo que todas leem e acompanham |
| `platform/shared` | Os modelos: conversas, provedores, configurações |
| `platform/renderer` | Cores, componentes, paleta de comandos, código colorido e telas comuns |

Uma peça sobe para a plataforma quando a segunda ferramenta precisa dela, não antes.

## Dados no computador

Tudo fica em `%APPDATA%\Dev Workstation`, ou em `~/.config/Dev Workstation` no Ubuntu:

| Caminho | Conteúdo |
|---|---|
| `settings.json` | Configurações de todas |
| `common.db` | Pastas confiáveis e recentes |
| `tools\<ferramenta>\<versão>` | Os programas instalados |
| `data\<ferramenta>` | Os dados de cada uma. Desinstalar não os apaga |
| `runtime\<versão>` | Só na versão portátil: o motor das ferramentas |
| `running` | Quais estão abertas, o que estão fazendo e por onde um agente as alcança |
| `agent\link.cmd`, ou `agent/link` | O que os CLIs executam para usar as ferramentas |

O IA Desktop de quem já o usava continua com os dados onde estavam. Eles não são movidos, porque o Git guarda o caminho completo de cada cópia de projeto.

## O caminho de um pedido

1. A página chama `window.app.metodo(...)`.
2. O `preload` leva o pedido pelo canal daquele método. Só existem os canais listados em `shared/ipc.ts`.
3. O processo principal confere a origem, valida os dados com zod e executa.
4. O que acontece depois volta como evento.

## A ligação dos agentes

O Claude Code e o Codex usam as ferramentas por MCP, o protocolo que os dois aceitam. A ligação fica na workstation, e não em uma ferramenta, e por isso vale no terminal, no IA Desktop e onde mais o CLI rodar.

1. Em **Ambiente**, o usuário conecta o CLI. A workstation usa o próprio comando dele (`claude mcp add`, `codex mcp add`) para registrar o arquivo `link` da pasta `agent`. O caminho desse arquivo nunca muda, e a workstation o reescreve quando uma atualização muda o programa de lugar.
2. O CLI executa a **ponte** (`workstation/src/main/agent`), que é o executável da workstation rodando como Node. Ela lê o `agent.json` de cada ferramenta instalada, sem abri-las, e oferece as ações.
3. Quando o agente usa uma ação, a ponte abre a ferramenta, se preciso, e entrega o pedido pela **porta** dela: um pipe deste computador, com nome e chave sorteados a cada abertura e guardados em `running`, na pasta do usuário.
4. A ferramenta confere o pedido com zod, pede a permissão do usuário quando for o caso e responde com textos e imagens.

Os CLIs desistem do que passa de cerca de um minuto. O que demora mais de 45 s devolve um número de espera, e o agente chama `wait` com ele.

Quem decide o que precisa de permissão é a ferramenta, em uma janela do sistema, porque o CLI pode estar configurado para não perguntar nada. Outro programa que rode com o usuário pode ler a chave e se passar por um agente, mas ele também já alcançaria tudo o que é do usuário.

## Segurança

- A página não é confiável: ela mostra texto escrito por modelos e por outros. Tudo o que ela manda é validado.
- Pacotes só são aceitos deste repositório, por HTTPS, e com o SHA-256 do catálogo. Nada em um pacote é extraído para fora da pasta dele.
- Projetos só são lidos e alterados em pastas confiáveis. A pergunta é feita em uma janela do sistema, que a página não consegue responder.
- A página só alcança os próprios arquivos do programa.
- O programa não faz login e não lê credenciais.

**Limite conhecido:** o catálogo e os pacotes vêm do mesmo lugar. Quem controlasse a conta do GitHub poderia publicar um pacote falso com o SHA-256 certo. Uma assinatura com chave guardada fora do GitHub resolveria. Vale fazer antes de distribuir para mais gente.
