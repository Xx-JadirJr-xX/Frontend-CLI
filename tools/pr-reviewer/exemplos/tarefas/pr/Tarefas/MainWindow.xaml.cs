using System.Windows;
using System.Windows.Controls;

namespace Tarefas;

public record Linha(Tarefa Tarefa)
{
    public string Rotulo => $"[{Tarefa.Prioridade.ToUpper()}] {Tarefa.Texto}";
}

public partial class MainWindow : Window
{
    readonly List<Tarefa> _tarefas = Repositorio.Carregar();

    public MainWindow()
    {
        InitializeComponent();
        Atualizar();
    }

    IEnumerable<Tarefa> Visiveis()
    {
        if (FiltroPendentes.IsChecked == true) return _tarefas.Where(t => !t.Concluida);
        if (FiltroConcluidas.IsChecked == true) return _tarefas.Where(t => t.Concluida);
        return _tarefas;
    }

    void Atualizar()
    {
        Lista.ItemsSource = Visiveis().Select(t => new Linha(t)).ToList();
        Contador.Text = $"{Lista.Items.Count} pendente(s)";
        Repositorio.Salvar(_tarefas);
    }

    void Adicionar_Click(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(NovaTarefa.Text)) return;
        _tarefas.Add(new Tarefa { Texto = NovaTarefa.Text.Trim(), Prioridade = (string)((ComboBoxItem)Prioridade.SelectedItem).Content });
        NovaTarefa.Clear();
        Atualizar();
    }

    void Remover_Click(object sender, RoutedEventArgs e)
    {
        _tarefas.RemoveAt(Lista.SelectedIndex);
        Atualizar();
    }

    void Filtro_Changed(object sender, RoutedEventArgs e)
    {
        if (IsLoaded) Atualizar();
    }

    void Exportar_Click(object sender, RoutedEventArgs e)
    {
        var destino = Repositorio.Exportar(Visiveis());
        MessageBox.Show($"Exportado com sucesso para {destino}", "Tarefas");
    }

    void Concluir_Click(object sender, RoutedEventArgs e) => Atualizar();
}
