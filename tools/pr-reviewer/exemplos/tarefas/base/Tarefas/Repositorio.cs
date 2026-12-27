using System.Text.Json;

namespace Tarefas;

public class Tarefa
{
    public string Texto { get; set; } = "";
    public bool Concluida { get; set; }
}

public static class Repositorio
{
    static string Arquivo => Path.Combine(Environment.GetEnvironmentVariable("APPDATA")!, "Tarefas", "tarefas.json");

    public static List<Tarefa> Carregar()
        => File.Exists(Arquivo) ? JsonSerializer.Deserialize<List<Tarefa>>(File.ReadAllText(Arquivo)) ?? [] : [];

    public static void Salvar(IEnumerable<Tarefa> tarefas)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Arquivo)!);
        File.WriteAllText(Arquivo, JsonSerializer.Serialize(tarefas));
    }
}
