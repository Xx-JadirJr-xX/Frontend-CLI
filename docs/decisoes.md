# Decisões

As escolhas que moldam o projeto, da mais recente para a mais antiga.

## Uma workstation com várias ferramentas (dezembro de 2026)

O projeto deixou de ser só o IA Desktop e passou a reunir várias ferramentas em um programa.

- **Um programa, e não um instalador por ferramenta.** As ferramentas dividem a janela, as configurações e a conexão com as IAs. O custo é que o instalador cresce com todas. Se o vídeo pesar demais, ele pode virar um download à parte.
- **Uma pasta por ferramenta, sem dependência entre elas.** Um erro na tela de uma não derruba as outras, e cada uma pode evoluir no próprio ritmo.
- **A plataforma só recebe o que a segunda ferramenta precisar.** Adivinhar o que será comum costuma dar errado.
- **O nome é Dev Workstation**, a estação de trabalho do desenvolvedor. IA Desktop passou a ser o nome só da primeira ferramenta.
- **Quem já usava continua na pasta de dados antiga**, `IA Desktop`. Ela não é movida: o Git guarda o caminho completo de cada cópia de projeto, e uma versão antiga pode ainda estar em uso. O identificador interno do instalador também não mudou, para ele atualizar as versões anteriores.

## Gemini só com chave de API (dezembro de 2026)

As regras do Gemini CLI proíbem que programas de terceiros usem o login dele para chegar aos serviços do Google. O FAQ indica a chave de API como o caminho aceito. Não há texto oficial sobre um programa que só abre o CLI original. Se o Gemini entrar, será com chave.

Fontes: [termos](https://geminicli.com/docs/resources/tos-privacy) e [FAQ](https://geminicli.com/docs/resources/faq/), lidos em 23/12/2026.

## Usar os CLIs oficiais, sem fazer login

O programa inicia o Claude Code e o Codex que o usuário já instalou e conectou. Assim ele não lida com senhas nem chaves, e as regras de cada conta continuam valendo. O custo é depender da instalação de cada um.

## Electron e TypeScript

Os dois CLIs têm integração em TypeScript, e a interface é toda web. Um só idioma nas duas pontas pesou mais que o tamanho menor que outras opções dariam.

## Revisão de cada entrega por uma IA

Cada PR é revisada pelo Codex no GPT-6.2-Sol, em esforço baixo. Sem limite de uso, a revisão vai para um Claude Opus 5.6 em esforço alto, com contexto limpo. Cada observação é aceita ou recusada com o motivo, em um comentário na PR.
