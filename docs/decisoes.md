# Decisões

As escolhas que moldam o projeto, da mais recente para a mais antiga.

## As ferramentas vêm todas no programa (dezembro de 2026)

Pedido do usuário: abrir a workstation e já ter tudo, sem instalar nem desinstalar ferramentas. Substitui a decisão seguinte na parte de baixar.

- **Cada ferramenta continua um aplicativo separado**, com pasta, processo, janela e dados próprios. Mudou só como ela chega ao computador.
- **Uma versão para tudo.** Com um pacote só, versões diferentes por ferramenta não diriam nada a quem usa.
- **O custo é o tamanho.** No Windows, o instalador passa a ter cerca de 200 MB e a versão portátil 260 MB, dos quais 80 são o FFmpeg. A portátil demora uns segundos a mais para abrir, porque se extrai a cada vez.
- **Uma correção em uma ferramenta pede uma versão nova de tudo**, que o usuário baixa à mão.
- **O catálogo e os pacotes já publicados continuam no GitHub.** As workstations 0.3 e 0.4 ainda os usam.

## Cada ferramenta é um aplicativo que a workstation baixa (dezembro de 2026)

Substituída em parte pela decisão acima.

Pedido do usuário: cada ferramenta com pasta, arquivos e instalação próprios, como na Adobe.

- **Um pacote por ferramenta, e não um executável por ferramenta.** Um instalador completo teria mais de 100 MB para cada uma, por causa do Electron. O pacote do IA Desktop tem 3 MB, porque usa o motor da workstation. Para o usuário o resultado é o mesmo: baixa, instala, atualiza e desinstala cada uma separadamente.
- **Um processo por ferramenta.** Uma que trava, ou que usa muita memória, não afeta as outras.
- **O IA Desktop também é baixado.** Ele segue as mesmas regras, o que prova que elas bastam para uma ferramenta grande.
- **Bibliotecas próprias em cada pasta.** Ferramentas diferentes podem evoluir ao mesmo tempo sem disputar arquivos.

## Uma workstation com várias ferramentas (dezembro de 2026)

O projeto deixou de ser só o IA Desktop e passou a reunir várias ferramentas em um programa.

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

## Agentes por MCP, na workstation

O Claude Code e o Codex usam as ferramentas por MCP, o único protocolo que os dois aceitam. A ligação fica na workstation porque assim vale em qualquer lugar em que o CLI rode, e cada ferramenta nova só precisa descrever as suas ações. A permissão é pedida pela ferramenta, porque o CLI pode estar configurado para não perguntar.

## No Ubuntu, só o pacote .deb (dezembro de 2026)

Desde a versão 24.04, o Ubuntu só deixa o Chromium isolar as páginas em programas com um perfil do AppArmor, que é instalado pelo pacote. Um AppImage teria de rodar sem esse isolamento, em um programa que mostra textos e páginas de terceiros. Por isso ele não é oferecido, e quem quiser rodar sem instalar tem o código.

O FFmpeg vem do sistema, que já cuida das atualizações dele e das obrigações da licença.

## Revisão de cada entrega por uma IA

Cada PR é revisada pelo Codex no GPT-6.2-Sol, em esforço baixo. Sem limite de uso, a revisão vai para um Claude Opus 5.6 em esforço alto, com contexto limpo. Cada observação é aceita ou recusada com o motivo, em um comentário na PR.
