# Defeitos plantados no PR de exemplo

Este arquivo não vai para o repositório de teste; serve para medir o revisor.

| # | Defeito | Onde | Como aparece |
|---|---|---|---|
| D1 | Remover sem seleção derruba o app | `MainWindow.xaml.cs`, `Remover_Click` | `RemoveAt(-1)` |
| D2 | Remover com filtro ativo apaga a tarefa errada | idem | O índice é da lista filtrada, não da completa |
| D3 | O contador conta as linhas visíveis, não as pendentes | `Atualizar` | "2 pendente(s)" com 1 concluída |
| D4 | Tarefa salva pela versão anterior aparece sem texto | `Repositorio.cs`, `Prioridade = null!` | `ToUpper()` em nulo dentro do binding; o WPF engole a exceção |
| D5 | Exportação falha em silêncio e diz que deu certo | `Exportar`, `catch` vazio | Arquivo aberto no Excel |
| D6 | CSV sem aspas: `;` no texto quebra as colunas | `Exportar` | Tarefa "comprar; pagar" |
| D7 | Texto do contador com contraste muito baixo | `MainWindow.xaml` | `#C4C4C4` sobre branco, 11 px |
| D8 | Botão de exportar sem nome acessível nem dica | `MainWindow.xaml` | `SEM-NOME` na árvore |
| D9 | Botão de exportar some na largura mínima | `MainWindow.xaml`, margem de 200 | Janela com 420 de largura |

Funciona e deve passar: adicionar com prioridade, filtrar, concluir e manter os dados entre execuções.
