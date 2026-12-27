using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;

class Win { public IntPtr Handle; public string Title; public Native.RECT Frame; }

/// <summary>The app being tested: its processes, its windows and what they look like.</summary>
class Session {
  /// <summary>The CLIs give up on what takes about a minute.</summary>
  const int LaunchSeconds = 45;
  const int MaxWidth = 1400;
  readonly string run, folder, pictures, logs, prefix;
  Process launcher;
  int launches, shots;
  string log = "";
  IntPtr active;

  // How the pixels of the last picture or list given to the agent relate to the screen.
  public Point Origin { get; private set; }
  public double Scale { get; private set; }
  /// <summary>Another window came to the front, so what was done may have been lost.</summary>
  public bool Disturbed;
  /// <summary>Where the app says that it has words, by window. With the screen off, some programs stop drawing and the picture comes out blank.</summary>
  public Func<Win, List<Rectangle>> WordsOf = w => new List<Rectangle>();

  public Session(string run, string folder, string pictures, string logs, string prefix) {
    this.run = run; this.folder = folder; this.pictures = pictures; this.logs = logs; this.prefix = prefix;
    Scale = 1;
  }

  /// <summary>The first one is the one on top.</summary>
  public List<Win> Windows() {
    var processes = Native.AppProcesses();
    var list = new List<Win>();
    Native.EnumWindows((h, _) => {
      if (!processes.Contains(Native.ProcessOf(h)) || !Native.IsWindowVisible(h) || Native.IsCloaked(h)) return true;
      var frame = Native.Frame(h);
      if (frame.Width > 4 && frame.Height > 4) list.Add(new Win { Handle = h, Title = Native.Title(h), Frame = frame });
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public bool Owns(IntPtr h) { var process = Native.ProcessOf(h); return process != 0 && Native.AppProcesses().Contains(process); }
  public Win Main() {
    var main = Windows().OrderByDescending(w => w.Title.Length > 0).ThenByDescending(w => (long)w.Frame.Width * w.Frame.Height).FirstOrDefault();
    if (main == null) throw new Failure("O app não tem janela aberta. " + Status());
    return main;
  }

  public string Launch() {
    if (run.Trim().Length == 0) throw new Failure("Não há comando para abrir o app nesta revisão.");
    if (Windows().Count > 0) return "O app já está aberto.\n" + Status();
    Close(true);
    log = Path.Combine(logs, prefix + "app-" + ++launches + ".log");
    var start = new ProcessStartInfo("cmd.exe", "/d /s /c \"chcp 65001>nul & " + run + "\"") {
      WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
      RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true,
      StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
    };
    var writer = TextWriter.Synchronized(new StreamWriter(log) { AutoFlush = true });
    launcher = Process.Start(start);
    launcher.StandardInput.Close();
    launcher.OutputDataReceived += (_, e) => { if (e.Data != null) writer.WriteLine(e.Data); };
    launcher.ErrorDataReceived += (_, e) => { if (e.Data != null) writer.WriteLine("[erro] " + e.Data); };
    launcher.BeginOutputReadLine();
    launcher.BeginErrorReadLine();

    var clock = Stopwatch.StartNew();
    while (clock.Elapsed.TotalSeconds < LaunchSeconds) {
      if (Windows().Count > 0) {
        // Time to be drawn, and to give way to the real one when it was only a splash.
        Thread.Sleep(1200);
        if (Windows().Count > 0) return "App aberto em " + clock.Elapsed.TotalSeconds.ToString("0.0") + " s.\n" + Status();
      }
      if (Native.AppProcesses().Count == 0) throw new Failure("O app fechou antes de mostrar uma janela. " + Status());
      Thread.Sleep(200);
    }
    throw new Failure("Nenhuma janela em " + LaunchSeconds + " s, e o comando continua rodando. Espere com `ui_wait` e veja `app_status`. " + Status());
  }

  public string Close(bool force) {
    if (!force) {
      // The same as the X of the window.
      Native.PostMessage(Main().Handle, 0x10, IntPtr.Zero, IntPtr.Zero);
      for (var i = 0; i < 25 && Native.AppProcesses().Count > 0; i++) Thread.Sleep(200);
      return Status();
    }
    foreach (var id in Native.AppProcesses()) {
      try { using (var process = Process.GetProcessById(id)) { process.Kill(); process.WaitForExit(3000); } }
      catch (ArgumentException) { }
      catch (InvalidOperationException) { }
      catch (System.ComponentModel.Win32Exception) { }
    }
    return "App encerrado.";
  }

  public string Status() {
    var text = new StringBuilder();
    var windows = Windows();
    text.AppendLine(windows.Count > 0 ? "Janelas:" : Native.AppProcesses().Count > 0 ? "Processo rodando, sem janela." : "App fechado.");
    foreach (var w in windows) text.AppendLine("- \"" + w.Title + "\" " + w.Frame.Width + "x" + w.Frame.Height + (Native.IsHungAppWindow(w.Handle) ? " NÃO RESPONDE" : "") + (Native.IsIconic(w.Handle) ? " minimizada" : ""));
    if (launcher != null && launcher.HasExited) text.AppendLine("Código de saída do comando: " + launcher.ExitCode);
    if (File.Exists(log)) {
      using (var reader = new StreamReader(new FileStream(log, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))) {
        var said = reader.ReadToEnd().Trim();
        // The beginning of an exception tells the cause. The end is only the stack of the framework.
        var errors = said.Split('\n').Where(l => l.Contains("Exception") || l.Contains("Unhandled") || l.Contains("Error:")).Take(6).Select(l => l.Trim()).ToList();
        if (errors.Count > 0) text.AppendLine("Erros escritos pelo app:\n" + string.Join("\n", errors));
        if (said.Length > 0) text.AppendLine("Últimas linhas do app:\n" + (said.Length > 1500 ? said.Substring(said.Length - 1500) : said));
      }
    }
    return text.ToString().Trim();
  }

  public void Focus(Win w) {
    Bring(w);
    var front = Native.GetForegroundWindow();
    active = Owns(front) ? front : IntPtr.Zero;
  }
  void Bring(Win w) {
    if (Native.IsIconic(w.Handle)) { Native.ShowWindow(w.Handle, 9); Thread.Sleep(250); }
    // A menu or a dialog of the app itself in the front is how it should be.
    if (Owns(Native.GetForegroundWindow())) return;
    const uint keep = 0x1 | 0x2 | 0x10;
    Native.SetWindowPos(w.Handle, new IntPtr(-1), 0, 0, 0, 0, keep);
    Native.SetWindowPos(w.Handle, new IntPtr(-2), 0, 0, 0, 0, keep);
    Native.SetForegroundWindow(w.Handle);
    if (!Owns(Native.GetForegroundWindow())) {
      uint process;
      var other = Native.GetWindowThreadProcessId(Native.GetForegroundWindow(), out process);
      var mine = Native.GetCurrentThreadId();
      Native.AttachThreadInput(mine, other, true);
      Native.BringWindowToTop(w.Handle);
      Native.SetForegroundWindow(w.Handle);
      Native.AttachThreadInput(mine, other, false);
    }
    Thread.Sleep(150);
  }

  /// <summary>So that what the use of the computer spoiled is not taken for a defect.</summary>
  public string Interference() {
    if (Windows().Count == 0 || Owns(Native.GetForegroundWindow())) return "";
    // What was done closed the active window: Windows puts another program in the front.
    if (active != IntPtr.Zero && !(Native.IsWindowVisible(active) && Owns(active))) return "";
    Disturbed = true;
    return "ATENÇÃO: outra janela do computador tomou a frente durante a ação. O efeito pode ter se perdido: confira o estado antes de decidir se repete. ";
  }
  public void RequireForeground() {
    if (Owns(Native.GetForegroundWindow())) return;
    if (Windows().Count > 0) Disturbed = true;
    throw new Failure("Outra janela do usuário está na frente e o Windows não liberou o foco. Nada foi digitado. Tente de novo.");
  }

  public Rectangle Measure() {
    var main = Main();
    if (Native.IsIconic(main.Handle)) { Native.ShowWindow(main.Handle, 9); Thread.Sleep(300); }
    var area = Windows().Select(w => Rectangle.FromLTRB(w.Frame.Left, w.Frame.Top, w.Frame.Right, w.Frame.Bottom)).Aggregate(Rectangle.Union);
    Origin = area.Location;
    Scale = Math.Max(1.0, area.Width / (double)MaxWidth);
    return area;
  }
  public Point ToScreen(double x, double y) { return new Point((int)Math.Round(Origin.X + x * Scale), (int)Math.Round(Origin.Y + y * Scale)); }
  public Point ToPicture(double x, double y) { return new Point((int)Math.Round((x - Origin.X) / Scale), (int)Math.Round((y - Origin.Y) / Scale)); }

  /// <summary>Only the windows of the app, even if covered, so nothing else of the screen of the user is seen.</summary>
  public Bitmap Capture() {
    for (var left = 4; ; left--) {
      bool blank;
      var picture = Draw(out blank);
      if (!blank) return picture;
      picture.Dispose();
      // It may only be late.
      if (left == 0) throw new Failure("A foto da janela saiu em branco, mas o app diz mostrar textos nela. A tela do computador pode estar apagada ou bloqueada, ou o app não desenhou. Nenhuma foto foi guardada, e nada visual pode ser concluído agora. Se continuar assim, o resultado é `blocked`.");
      Thread.Sleep(500);
    }
  }
  static bool IsFlat(Bitmap picture, Rectangle area) {
    var first = picture.GetPixel(area.X, area.Y);
    for (var y = area.Top; y < area.Bottom; y++) for (var x = area.Left; x < area.Right; x++) if (picture.GetPixel(x, y) != first) return false;
    return true;
  }
  /// <summary>One label may be hidden in some way that the app does not tell. All of them, no.</summary>
  bool IsBlank(Win w, Bitmap picture, Native.RECT place) {
    var words = WordsOf(w).Select(r => { r.Offset(-place.Left, -place.Top); r.Intersect(new Rectangle(Point.Empty, picture.Size)); return r; }).Where(r => r.Width > 3 && r.Height > 3).ToList();
    return words.Count > 1 && words.All(r => IsFlat(picture, r));
  }
  Bitmap Draw(out bool blank) {
    blank = false;
    var area = Measure();
    var full = new Bitmap(area.Width, area.Height, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(full)) {
      g.Clear(Color.FromArgb(32, 32, 32));
      foreach (var w in Enumerable.Reverse(Windows())) {
        Native.RECT r;
        Native.GetWindowRect(w.Handle, out r);
        if (r.Width <= 0 || r.Height <= 0) continue;
        using (var one = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppRgb)) {
          using (var inside = Graphics.FromImage(one)) {
            var dc = inside.GetHdc();
            // 2 also gets what is drawn by the graphics card, as in WPF and Chromium.
            try { Native.PrintWindow(w.Handle, dc, 2); } finally { inside.ReleaseHdc(dc); }
          }
          blank |= IsBlank(w, one, r);
          g.DrawImage(one, new Rectangle(w.Frame.Left - area.X, w.Frame.Top - area.Y, w.Frame.Width, w.Frame.Height), new Rectangle(w.Frame.Left - r.Left, w.Frame.Top - r.Top, w.Frame.Width, w.Frame.Height), GraphicsUnit.Pixel);
        }
      }
    }
    return full;
  }

  /// <summary>Keeps it whole as evidence, and returns it in the size the agent sees.</summary>
  public object[] Screenshot(string name) {
    using (var full = Capture()) {
      var slug = new string(name.ToLowerInvariant().Select(c => c < 128 && char.IsLetterOrDigit(c) ? c : '-').ToArray()).Trim('-');
      var file = prefix + (++shots).ToString("00") + (slug.Length > 0 ? "-" + slug.Substring(0, Math.Min(40, slug.Length)) : "") + ".png";
      full.Save(Path.Combine(pictures, file), ImageFormat.Png);
      var size = new Size((int)(full.Width / Scale), (int)(full.Height / Scale));
      using (var memory = new MemoryStream()) {
        if (Scale > 1) using (var small = new Bitmap(full, size)) small.Save(memory, ImageFormat.Png);
        else full.Save(memory, ImageFormat.Png);
        return new object[] {
          new { type = "text", text = "Evidência: " + file + " (" + size.Width + "x" + size.Height + ")" },
          new { type = "image", data = Convert.ToBase64String(memory.ToArray()), mimeType = "image/png" },
        };
      }
    }
  }

  public string Resize(int width, int height) {
    var main = Main();
    var k = Native.GetDpiForWindow(main.Handle) / 96.0;
    Native.ShowWindow(main.Handle, 9);
    // Windows counts a border that it does not draw.
    Native.RECT whole;
    Native.GetWindowRect(main.Handle, out whole);
    var seen = Native.Frame(main.Handle);
    Native.SetWindowPos(main.Handle, IntPtr.Zero, 0, 0, (int)(width * k) + whole.Width - seen.Width, (int)(height * k) + whole.Height - seen.Height, 0x4 | 0x10 | 0x2);
    Thread.Sleep(500);
    var frame = Main().Frame;
    return "Janela agora com " + (frame.Width / k).ToString("0") + "x" + (frame.Height / k).ToString("0") + " pixels efetivos. Se difere do pedido, o app impõe um limite.";
  }
}
