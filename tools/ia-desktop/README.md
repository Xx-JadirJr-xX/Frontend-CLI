# IA Desktop

Reúne o Claude Code e o Codex em uma única interface, usando os CLIs oficiais já instalados e com login feito pelo usuário. Precisa de pelo menos um deles.

## Recursos

- **Conversas** com respostas em tempo real, perguntas em formulário e aprovação de comandos e arquivos
- **Mensagens completas**: imagens e arquivos anexados, menções a arquivos com `@` e os comandos de cada CLI com `/`
- **Histórico** dos dois CLIs por projeto, incluindo as conversas iniciadas no terminal, que podem continuar aqui
- **Organização**: fixar, renomear, arquivar e pesquisar o texto das conversas
- **Tela dividida** com duas conversas lado a lado
- **Painel do projeto** com alterações, comentários por linha, editor, busca em todo o projeto, terminal, prévia do site e uso de tokens
- **Trabalho em paralelo**: cada conversa pode ter sua própria cópia do projeto (um worktree do Git), com commit e integração pela interface
- **Git** com árvore de commits, branches, fetch, pull, push, commit de arquivos escolhidos, stash, merge, rebase, cherry-pick e reversão. Conflitos são resolvidos na tela ou por uma IA, e a última operação pode ser desfeita. O que mexe nos arquivos é recusado enquanto uma IA trabalha no repositório
- **Passagem entre IAs**: uma revisa o trabalho da outra ou continua a conversa, recebendo a transcrição dela
- **Extensões**: servidores MCP de cada CLI e as instruções em `CLAUDE.md` e `AGENTS.md`

## Atalhos

| Atalho | O que faz |
|---|---|
| `Ctrl+Shift+H` | Abrir a Dev Workstation, com todas as ferramentas |
| `Ctrl+Shift+P` | Todos os comandos |
| `Ctrl+K` | Buscar nas conversas |
| `Ctrl+P` | Abrir um arquivo do projeto |
| `Ctrl+N`, `Ctrl+W` | Nova conversa, fechar |
| `Ctrl+Tab`, `Ctrl+Shift+Tab` | Próxima conversa, anterior |
| `Ctrl+Alt+S` | Ir para a outra conversa da tela dividida |
| `Ctrl+B`, `Ctrl+J` | Mostrar ou esconder a barra lateral e o painel |
| `Ctrl+Shift+G`, `Ctrl+Shift+E`, `Ctrl+Shift+F`, `Ctrl+'` | Alterações, arquivos, busca e terminal |
| `Ctrl+,` | Configurações |
| `Ctrl+Alt+D` | Abrir o IA Desktop de qualquer programa, com ele em execução. Pode ser trocado nas configurações |

## Limites conhecidos

- No Codex, perguntas com opções só acontecem no modo Planejar.
- O custo é uma estimativa do Claude. O Codex não informa esse valor.
- As IAs não compartilham o histórico. Ao continuar uma conversa na outra IA, vai a transcrição. Em conversas muito longas, vão o começo e o fim, e parte do meio é omitida.
- A prévia do site abre endereços da internet, mas foi feita para o servidor do seu projeto: nega permissões e downloads, e links de nova janela abrem no navegador.
- Ao sair do programa, o texto não enviado fica guardado, mas os anexos precisam ser adicionados de novo.
- Na lista de servidores MCP, chaves e senhas são escondidas pelo formato. Uma que não pareça uma pode aparecer. Servidores que pedem chave devem ser adicionados pelo terminal.

O pacote tem cerca de 3 MB.
