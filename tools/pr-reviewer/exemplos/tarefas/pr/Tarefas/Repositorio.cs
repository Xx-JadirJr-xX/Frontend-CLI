using System.Text;
using System.Text.Json;

namespace Tarefas;

public class Tarefa
{
    public string Texto { get; set; } = "";
    public bool Concluida { get; set; }
    public string Prioridade { get; set; } = null!;
}

public static class Repositorio
{
    static string Pasta => Path.Combine(Environment.GetEnvironmentVariable("APPDATA")!, "Tarefas");
    static string Arquivo => Path.Combine(Pasta, "tarefas.json");

    public static List<Tarefa> Carregar()
        => File.Exists(Arquivo) ? JsonSerializer.Deserialize<List<Tarefa>>(File.ReadAllText(Arquivo)) ?? [] : [];

    public static void Salvar(IEnumerable<Tarefa> tarefas)
    {
        Directory.CreateDirectory(Pasta);
        File.WriteAllText(Arquivo, JsonSerializer.Serialize(tarefas));
    }

    public static string Exportar(IEnumerable<Tarefa> tarefas)
    {
        var destino = Path.Combine(Pasta, "tarefas.csv");
        try
        {
            var csv = new StringBuilder("tarefa;prioridade;concluida\n");
            foreach (var t in tarefas)
                csv.Append(t.Texto).Append(';').Append(t.Prioridade).Append(';').Append(t.Concluida).Append('\n');
            File.WriteAllText(destino, csv.ToString());
        }
        catch (Exception) { }
        return destino;
    }
}
