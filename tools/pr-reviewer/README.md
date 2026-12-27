# Revisor de PR

Lê a mudança, compila e testa o aplicativo na tela, e diz se a PR pode entrar. Usa o Claude Code e o Codex que você já tem. Com os dois, um confere o que o outro achou.

## Revisar

1. Clique em **Nova revisão** e cole o endereço da PR no GitHub. Com `dono/repositório`, a ferramenta mostra as PRs abertas. Para uma mudança que ainda não virou PR, escolha a pasta do repositório e os dois branches.
2. Escolha quem revisa e quantos cenários de teste criar, no máximo.
3. Enquanto a IA lê o código, confira os comandos que vão compilar e abrir o aplicativo. Nada da PR roda antes de você permitir, e a pergunta vem em toda revisão.
4. Durante os cenários, **não mexa no mouse nem no teclado**: a IA usa os dois. Se outra janela tomar a frente, o cenário recomeça do zero uma vez.

| Etapa | O que acontece |
|---|---|
| Leitura da PR | Baixa o repositório para uma cópia própria. A sua pasta não é tocada |
| Entendimento | A IA diz o que muda, as telas afetadas e os riscos |
| Revisão do código | Cinco olhares: lógica, falhas silenciosas, segurança e dados, interface, testes |
| Conferência | Outra conversa, de preferência na outra IA, tenta derrubar cada achado |
| Cenários | A IA escreve os testes, com passos e resultado esperado |
| Compilação e testes | Roda os comandos que você permitiu. Teste que falha roda de novo, para descartar instabilidade |
| Execução | Um cenário por vez, com o aplicativo aberto do zero e imagens como prova |
| Visual, uso e acessibilidade | Tamanhos de janela, teclado, contraste, nomes e mensagens |

## Veredito

Quem decide são regras, e não a IA:

- **Reprovar**: achado grave confirmado, aplicativo que não compila, cenário importante que falhou ou problema crítico visto na tela.
- **Aprovar com ressalvas**: achado médio, testes do projeto que falharam, cenário menor que falhou, verificação do GitHub que falhou ou problema visual ou de uso.
- **Inconclusivo**: nada grave, mas algo não foi coberto. Também é o resultado quando o aplicativo não compila aqui, mas compila no GitHub.
- **Aprovar**: o resto.

Um cenário só conta como **passou** com uma imagem que comprove e todos os passos feitos.

O relatório sai em HTML com as imagens, em Markdown, em JSON ou como comentário na PR, depois que você confirma. As revisões ficam na lista, e **Revisar de novo** cria outra, sem apagar a anterior.

## Os comandos

- São sugeridos pela IA, a partir dos arquivos do projeto, e você corrige o que precisar. Os que você permitiu voltam como sugestão na próxima vez. **Esquecer**, em Nova revisão, apaga a sugestão.
- `{dados}` no comando de abrir vira uma pasta de dados só daquele cenário. Use com a opção do aplicativo que muda a pasta, como `App.exe --data-dir="{dados}"`. Sem ela, um aplicativo pode usar os seus dados de verdade.

## Atalhos

| Atalho | O que faz |
|---|---|
| `Ctrl+N` | Nova revisão |
| `Alt+Home` | Todas as revisões |
| `Ctrl+Shift+P` | Buscar revisões e comandos |

## Privacidade e segurança

- O código da PR e as imagens do aplicativo testado vão para as IAs escolhidas.
- Rodar uma PR é executar código de outra pessoa **com o seu usuário do Windows**. Não há máquina virtual. A ferramenta avisa quando a PR vem de uma cópia do repositório que é de outra pessoa.
- Os comandos não recebem chaves, tokens nem senhas que estejam nas variáveis de ambiente.
- As IAs não alcançam os seus arquivos. Só têm ações que leem aquele repositório e que usam o aplicativo testado.
- O motorista só clica e digita nas janelas do aplicativo que ele abriu, recusa as teclas que saem dele e encerra tudo no fim.
- A leitura no GitHub usa o login do GitHub CLI (`gh`), que a ferramenta não vê.

## Limites

- Usar o aplicativo na tela só existe no Windows. No Ubuntu, a ferramenta lê o código e roda os comandos, e o resultado nunca é Aprovar.
- O aplicativo testado precisa abrir uma janela. Um que rode como administrador não aceita os cliques.
- Os problemas da etapa visual não são conferidos por outra IA.
- Deixe a tela do computador ligada e desbloqueada. Com ela apagada, alguns aplicativos param de se desenhar. A ferramenta impede que ela apague sozinha durante os testes, e recusa fotos em branco.
- Uma revisão por vez. Revisar de novo a mesma PR pode trazer achados diferentes.
- Se um processo do teste segurar arquivos, a cópia compilada sai na próxima vez que a ferramenta abrir.

## Desenvolver

- O que as IAs procuram está em `src/main/skills` e, no que a Designer Review também usa, em `platform/main/pull/skills`.
- `driver` é o motorista, em C#. O compilador que já vem no Windows gera o programa no build, sem instalar o .NET. Por isso o código usa só o C# 5.
- `npm run e2e -- pr-reviewer` abre um programa de prova e usa o mouse de verdade por alguns segundos.
- `exemplos/tarefas/criar-repositorio.ps1` cria um aplicativo com nove defeitos conhecidos, listados no `GABARITO.md`, para medir a revisão. Compilar esse exemplo pede o .NET 8 SDK.
- `exemplos/relatorio*` são relatórios da versão anterior da ferramenta, um programa separado chamado RevisorDePR. As imagens com dados pessoais foram trocadas por um aviso.

O desenho e o que falta estão no [plano](PLANO.md).
