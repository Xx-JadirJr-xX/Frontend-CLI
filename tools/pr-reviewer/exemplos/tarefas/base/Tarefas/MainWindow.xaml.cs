using System.Windows;

namespace Tarefas;

public partial class MainWindow : Window
{
    readonly List<Tarefa> _tarefas = Repositorio.Carregar();

    public MainWindow()
    {
        InitializeComponent();
        Atualizar();
    }

    void Atualizar()
    {
        Lista.ItemsSource = _tarefas.ToList();
        Contador.Text = $"{_tarefas.Count(t => !t.Concluida)} pendente(s)";
        Repositorio.Salvar(_tarefas);
    }

    void Adicionar_Click(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(NovaTarefa.Text)) return;
        _tarefas.Add(new Tarefa { Texto = NovaTarefa.Text.Trim() });
        NovaTarefa.Clear();
        Atualizar();
    }

    void Remover_Click(object sender, RoutedEventArgs e)
    {
        if (Lista.SelectedItem is not Tarefa t) return;
        _tarefas.Remove(t);
        Atualizar();
    }

    void Concluir_Click(object sender, RoutedEventArgs e) => Atualizar();
}
