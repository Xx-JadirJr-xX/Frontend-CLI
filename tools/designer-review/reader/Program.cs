using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

/// <summary>
/// Looks at and drives one program of Windows, for the Designer Review. Each line that comes in is a
/// request in JSON, and each one gets a line back. It ends with the program that started it.
/// </summary>
static class Program {
  static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 20 };
  static readonly object Output = new object();
  static TextWriter answers;
  static Subject subject;
  static Elements elements;
  static Watch watch;
  static bool whole;
  static uint parent;

  [MTAThread]
  static void Main(string[] args) {
    // Every measure in real pixels, in any monitor.
    Native.SetProcessDpiAwarenessContext(new IntPtr(-4));
    var utf8 = new UTF8Encoding(false);
    answers = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true };
    uint.TryParse(args.Length > 0 ? args[0] : "", out parent);
    using (var requests = new StreamReader(Console.OpenStandardInput(), utf8)) {
      for (var line = requests.ReadLine(); line != null; line = requests.ReadLine()) {
        var request = Json.Deserialize<Dictionary<string, object>>(line);
        var answer = new Dictionary<string, object> { { "id", request["id"] } };
        try {
          answer["result"] = Handle((string)request["do"], request);
        } catch (Failure failure) {
          answer["error"] = failure.Message;
        } catch (Exception error) {
          answer["error"] = "O leitor de janelas falhou: " + error.Message;
        }
        Write(answer);
      }
    }
    if (watch != null) watch.End();
    if (subject != null) subject.Restore();
  }
  static void Write(object value) {
    var line = Json.Serialize(value);
    lock (Output) answers.WriteLine(line);
  }

  static int Number(Dictionary<string, object> request, string name) { return Convert.ToInt32(request[name]); }
  static string Text(Dictionary<string, object> request, string name) { return Convert.ToString(request[name]); }
  static Subject Now { get { if (subject == null) throw new Failure("Nenhuma janela foi escolhida."); return subject; } }

  static object Handle(string what, Dictionary<string, object> request) {
    switch (what) {
      case "windows": return Windows();
      case "attach": {
        if (subject != null) subject.Restore();
        subject = new Subject(new IntPtr(Convert.ToInt64(request["window"])));
        whole = (bool)request["whole"];
        if (elements == null) elements = new Elements();
        return Now.Window.ToInt64();
      }
      case "fit": Now.Fit(Number(request, "width"), Number(request, "height"), whole); return Now.Settle(3000, whole);
      case "restore": Now.Restore(); return true;
      case "settle": return Now.Settle(Number(request, "limit"), whole);
      case "look": return Look(request);
      case "glance": using (var picture = Now.Picture(whole)) return Encode(picture);
      case "click": return Act(delegate { if (elements.Click(Number(request, "element"))) return; var at = Reach(Number(request, "element")); Mouse.Click(at.X, at.Y); });
      case "hover": return Act(delegate { var at = Reach(Number(request, "element")); Mouse.Move(at.X, at.Y); });
      case "focus": return Act(delegate { Now.Front(); if (!elements.Focus(Number(request, "element"))) throw new Failure("Não recebe o foco."); });
      case "type": return Act(delegate { Type(Number(request, "element"), Text(request, "text")); });
      case "choose": return Act(delegate { if (!elements.Choose(Number(request, "element"), Text(request, "option"))) throw new Failure("Não tem essa opção."); });
      case "options": return elements.Options(Number(request, "element"));
      case "show": elements.Show(Number(request, "element")); return true;
      case "press": return Act(delegate { Now.Front(); Keyboard.Tap((ushort)Number(request, "key")); });
      case "scroll": return Act(delegate { if (!elements.Scroll(Now.Window, Convert.ToDouble(request["y"]))) throw new Failure("Nada nesta janela rola."); });
      case "raise": Now.Raise(); return true;
      case "front": Now.Front(); return true;
      case "close": Native.PostMessage(Now.Window, 0x10, IntPtr.Zero, IntPtr.Zero); return true;
      case "watch":
        Now.Front();
        watch = new Watch(Now, whole, delegate(Dictionary<string, object> step) { Write(new Dictionary<string, object> { { "watched", step } }); });
        return true;
      case "unwatch":
        if (watch != null) watch.End();
        watch = null;
        return true;
      default: throw new Failure("Pedido desconhecido: " + what);
    }
  }

  /// <summary>
  /// Where to put the mouse to use an element. Something may still be over it, as a window that always
  /// stays on top, and what is there would get the click.
  /// </summary>
  static Native.Point Reach(int element) {
    elements.Show(element);
    Now.Front();
    var at = elements.MiddleOf(element);
    if (!Now.Layers().Contains(Native.GetAncestor(Native.WindowFromPoint(at), 2)) || !elements.IsAt(element, at)) throw new Failure("Há algo na frente do que seria usado. Deixe a janela da aplicação livre e tente de novo.");
    return at;
  }

  /// <summary>Does something, waits for the program to finish and goes along to a window it may have opened.</summary>
  static object Act(Action action) {
    var before = Now.Mains();
    action();
    Thread.Sleep(80);
    Now.Follow(before);
    return Now.Settle(5000, whole);
  }

  static void Type(int element, string text) {
    if (elements.Write(element, text)) return;
    Now.Front();
    if (elements.IsSecret(element) || !elements.Focus(element)) throw new Failure("Não aceita texto.");
    Keyboard.SelectAll();
    if (text == "") Keyboard.Tap(0x2E);
    else Keyboard.Write(text);
  }

  static object Windows() {
    var own = Native.ProgramOf(parent);
    var found = new List<object>();
    foreach (var window in Native.Windows()) {
      if (!Subject.IsMain(window)) continue;
      var process = Native.ProcessOf(window);
      var program = Native.ProgramOf(process);
      // Not this tool, nor the others of the workstation.
      if (process == parent || (program == own && !own.EndsWith("electron.exe", StringComparison.OrdinalIgnoreCase))) continue;
      if (Native.ClassOf(window) == "Progman") continue;
      var rect = Native.ContentOf(window);
      found.Add(new Dictionary<string, object> { { "window", window.ToInt64() }, { "title", Native.TitleOf(window) }, { "program", program }, { "process", process }, { "width", rect.Width }, { "height", rect.Height } });
    }
    return found;
  }

  static object Look(Dictionary<string, object> request) {
    for (var left = 4; ; left--) {
      var seen = See((bool)request["picture"]);
      if (seen != null) return seen;
      // It may only be late.
      if (left == 0) throw new Failure("A imagem da janela saiu em branco, mas o programa diz mostrar textos nela. A tela do computador pode estar apagada ou bloqueada. Deixe-a ligada e tente de novo.");
      Thread.Sleep(500);
    }
  }

  static readonly HashSet<string> Worded = new HashSet<string> { "text", "button", "checkbox", "radio", "link", "tab", "menuitem" };

  /// <summary>
  /// Whether a window tells what it has and shows nothing of it: with the screen off, some programs stop drawing.
  /// One label may be hidden in some way that the program does not tell. All of them, no.
  /// </summary>
  static bool IsBlank(Bitmap picture, List<IntPtr> layers, List<Dictionary<string, object>> found, Native.Rect frame, double scale) {
    var bytes = Subject.Bytes(picture);
    for (var layer = 0; layer < layers.Count; layer++) {
      var content = Native.ContentOf(layers[layer]);
      var inside = Rectangle.Intersect(new Rectangle(Point.Empty, picture.Size), Rectangle.FromLTRB(content.Left - frame.Left, content.Top - frame.Top, content.Right - frame.Left, content.Bottom - frame.Top));
      var above = layers.GetRange(layer + 1, layers.Count - layer - 1).ConvertAll(delegate(IntPtr window) { var rect = Native.RectOf(window); return Rectangle.FromLTRB(rect.Left - frame.Left, rect.Top - frame.Top, rect.Right - frame.Left, rect.Bottom - frame.Top); });
      int words = 0, drawn = 0;
      foreach (var element in found) {
        if ((int)element["layer"] != layer || (bool)element["hidden"] || !Worded.Contains((string)element["kind"]) || ((string)element["name"]).Trim() == "") continue;
        var area = new Rectangle((int)((double)element["x"] * scale), (int)((double)element["y"] * scale), (int)((double)element["width"] * scale), (int)((double)element["height"] * scale));
        if (area.Width < 4 || area.Height < 4 || !inside.Contains(area) || above.Exists(delegate(Rectangle other) { return other.IntersectsWith(area); })) continue;
        words++;
        if (!IsFlat(bytes, picture.Width, area)) { drawn++; break; }
      }
      if (words > 1 && drawn == 0) return true;
    }
    return false;
  }
  static bool IsFlat(byte[] bytes, int width, Rectangle area) {
    var first = (area.Top * width + area.Left) * 4;
    for (var y = area.Top; y < area.Bottom; y++) for (var x = area.Left; x < area.Right; x++) for (var part = 0; part < 3; part++) if (bytes[(y * width + x) * 4 + part] != bytes[first + part]) return false;
    return true;
  }

  /// <summary>null when a picture was asked for and there is nothing in it.</summary>
  static object See(bool withPicture) {
    var quiet = Now.Settle(5000, whole);
    var frame = Now.Frame(whole);
    var scale = Now.Scale;
    using (var picture = Now.Picture(whole)) {
      var size = new Size(Math.Max(1, (int)Math.Round(picture.Width / scale)), Math.Max(1, (int)Math.Round(picture.Height / scale)));
      var layers = Now.Layers();
      var found = elements.Read(layers, frame, scale);
      if (withPicture && IsBlank(picture, layers, found, frame, scale)) return null;
      return new Dictionary<string, object> { { "width", size.Width }, { "height", size.Height }, { "scale", scale }, { "quiet", quiet }, { "full", elements.Full }, { "title", Native.TitleOf(Now.Window) }, { "elements", found }, { "picture", withPicture ? Encode(picture, size) : "" } };
    }
  }

  static string Encode(Bitmap picture) { return Encode(picture, new Size((int)Math.Round(picture.Width / Now.Scale), (int)Math.Round(picture.Height / Now.Scale))); }
  static string Encode(Bitmap picture, Size size) {
    if (size == picture.Size) return Png(picture);
    // The size a person would call it, whatever the scale of the monitor.
    using (var small = new Bitmap(size.Width, size.Height, PixelFormat.Format32bppRgb)) {
      using (var paint = Graphics.FromImage(small)) {
        paint.InterpolationMode = InterpolationMode.HighQualityBicubic;
        paint.PixelOffsetMode = PixelOffsetMode.HighQuality;
        paint.DrawImage(picture, new Rectangle(Point.Empty, size));
      }
      return Png(small);
    }
  }
  static string Png(Bitmap picture) {
    using (var stream = new MemoryStream()) {
      picture.Save(stream, ImageFormat.Png);
      return Convert.ToBase64String(stream.ToArray());
    }
  }
}
