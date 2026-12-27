using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

/// <summary>
/// Opens and drives the app of a pull request, for the reviewer. The first line that comes in says what the app
/// is, and each one after it is a request in JSON, which gets a line back. The app ends with this program.
/// </summary>
static class Program {
  static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 20 };

  static string Text(Dictionary<string, object> input, string name) { object value; return input.TryGetValue(name, out value) ? value as string : null; }
  static double? Number(Dictionary<string, object> input, string name) { object value; return input.TryGetValue(name, out value) && value != null ? (double?)Convert.ToDouble(value) : null; }
  static bool Flag(Dictionary<string, object> input, string name) { object value; return input.TryGetValue(name, out value) && value is bool && (bool)value; }

  // The same thread always, and not one of the interface: what the accessibility of Windows asks for.
  [MTAThread]
  static void Main() {
    var utf8 = new UTF8Encoding(false);
    var answers = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true };
    using (var requests = new StreamReader(Console.OpenStandardInput(), utf8)) {
      var first = Json.Deserialize<Dictionary<string, object>>(requests.ReadLine());
      Native.EnterJob();
      var app = new Session(Text(first, "run"), Text(first, "folder"), Text(first, "pictures"), Text(first, "logs"), Text(first, "prefix"));
      var ui = new Ui(app);
      for (var line = requests.ReadLine(); line != null; line = requests.ReadLine()) {
        var request = Json.Deserialize<Dictionary<string, object>>(line);
        var answer = new Dictionary<string, object> { { "id", request["id"] } };
        app.Disturbed = false;
        try {
          var result = Handle((string)request["do"], (Dictionary<string, object>)request["input"], app, ui);
          answer["content"] = result as object[] ?? new object[] { new { type = "text", text = (string)result } };
        } catch (Failure failure) {
          answer["error"] = failure.Message;
        } catch (Exception error) {
          answer["error"] = "O motorista falhou: " + error.Message;
        }
        answer["disturbed"] = app.Disturbed;
        answers.WriteLine(Json.Serialize(answer));
      }
      app.Close(true);
    }
  }

  static object Handle(string what, Dictionary<string, object> input, Session app, Ui ui) {
    var id = Text(input, "ref");
    double? x = Number(input, "x"), y = Number(input, "y");
    switch (what) {
      case "app_launch": return app.Launch();
      case "app_status": return app.Status();
      case "app_close": return app.Close(Flag(input, "forcar"));
      case "ui_tree": return ui.Tree(Text(input, "filtro"));
      case "ui_screenshot": return app.Screenshot(Text(input, "nome"));
      case "ui_click": return ui.Click(id, x, y, Text(input, "botao") == "direito", Flag(input, "duplo"));
      case "ui_hover": return ui.Hover(id, x, y);
      case "ui_type": return ui.Type(id, Text(input, "texto"), Flag(input, "limpar"));
      case "ui_keys": return ui.Keys(Text(input, "teclas"), (int)(Number(input, "vezes") ?? 1));
      case "ui_scroll": return ui.Scroll(id, x, y, Text(input, "direcao"), (int)(Number(input, "passos") ?? 3));
      case "ui_contrast": return ui.Contrast(id, x, y, Number(input, "largura"), Number(input, "altura"));
      case "ui_wait": return ui.Wait(Text(input, "texto"), Flag(input, "sumir"), (int)Number(input, "ms").Value);
      case "ui_resize": return app.Resize((int)Number(input, "largura").Value, (int)Number(input, "altura").Value);
      default: throw new Failure("Ação desconhecida: " + what);
    }
  }
}
