using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

/// <summary>What is inside of the windows of the app, and the mouse and the keyboard on it.</summary>
class Ui {
  const int MaxNodes = 350;
  readonly Session app;
  readonly Dictionary<string, AutomationElement> known = new Dictionary<string, AutomationElement>();
  public Ui(Session app) { this.app = app; app.WordsOf = WordsOf; }

  static readonly HashSet<ControlType> Worded = new HashSet<ControlType> { ControlType.Text, ControlType.Button, ControlType.CheckBox, ControlType.RadioButton, ControlType.Hyperlink, ControlType.TabItem, ControlType.MenuItem };
  static List<Rectangle> WordsOf(Win w) {
    var found = new List<Rectangle>();
    var content = Native.Content(w.Handle);
    var inside = Rectangle.FromLTRB(content.Left, content.Top, content.Right, content.Bottom);
    Action<AutomationElement> walk = null;
    walk = e => {
      var c = e.Cached;
      var r = c.BoundingRectangle;
      if (Worded.Contains(c.ControlType) && c.Name.Trim().Length > 0 && !c.IsOffscreen && !r.IsEmpty && !double.IsInfinity(r.X)) {
        var area = Rectangle.FromLTRB((int)r.Left, (int)r.Top, (int)r.Right, (int)r.Bottom);
        if (inside.Contains(area)) found.Add(area);
      }
      foreach (AutomationElement child in e.CachedChildren) walk(child);
    };
    try { walk(AutomationElement.FromHandle(w.Handle).GetUpdatedCache(Cache(TreeScope.Subtree))); }
    catch (Exception error) { if (!IsGone(error)) throw; }
    return found;
  }

  static readonly HashSet<ControlType> Interactive = new HashSet<ControlType> {
    ControlType.Button, ControlType.CheckBox, ControlType.ComboBox, ControlType.Edit, ControlType.Hyperlink, ControlType.ListItem,
    ControlType.MenuItem, ControlType.RadioButton, ControlType.Slider, ControlType.Spinner, ControlType.SplitButton, ControlType.TabItem, ControlType.TreeItem,
  };

  static CacheRequest Cache(TreeScope scope) {
    var cache = new CacheRequest { TreeScope = scope, AutomationElementMode = AutomationElementMode.Full };
    foreach (var property in new[] {
      AutomationElement.NameProperty, AutomationElement.AutomationIdProperty, AutomationElement.ControlTypeProperty,
      AutomationElement.BoundingRectangleProperty, AutomationElement.IsEnabledProperty, AutomationElement.IsOffscreenProperty,
      AutomationElement.HasKeyboardFocusProperty, AutomationElement.RuntimeIdProperty, AutomationElement.IsPasswordProperty,
      ValuePattern.ValueProperty, TogglePattern.ToggleStateProperty, SelectionItemPattern.IsSelectedProperty,
      ExpandCollapsePattern.ExpandCollapseStateProperty, RangeValuePattern.ValueProperty,
    }) cache.Add(property);
    return cache;
  }
  /// <summary>It closed while it was being read.</summary>
  static bool IsGone(Exception error) { return error is ElementNotAvailableException || error is InvalidOperationException || error is COMException; }

  List<AutomationElement> Roots() {
    var list = new List<AutomationElement>();
    foreach (var w in app.Windows()) {
      try { list.Add(AutomationElement.FromHandle(w.Handle).GetUpdatedCache(Cache(TreeScope.Subtree))); }
      catch (Exception error) { if (!IsGone(error)) throw; }
    }
    return list;
  }

  static string TextOf(AutomationElement e, AutomationProperty p) { return e.GetCachedPropertyValue(p, true) as string ?? ""; }
  static string Cut(string text, int size) { text = text.Replace("\r", " ").Replace("\n", " "); return text.Length <= size ? text : text.Substring(0, size) + "…"; }

  static string Describe(AutomationElement e) {
    var c = e.Cached;
    var text = new StringBuilder(c.ControlType.ProgrammaticName.Replace("ControlType.", ""));
    if (c.Name.Length > 0) text.Append(" \"" + Cut(c.Name, 120) + "\"");
    else if (Interactive.Contains(c.ControlType)) text.Append(" SEM-NOME");
    if (c.AutomationId.Length > 0) text.Append(" id=" + Cut(c.AutomationId, 50));
    var value = c.IsPassword ? "" : TextOf(e, ValuePattern.ValueProperty);
    if (value.Length > 0 && value != c.Name) text.Append(" valor=\"" + Cut(value, 120) + "\"");
    var range = e.GetCachedPropertyValue(RangeValuePattern.ValueProperty, true);
    if (range is double) text.Append(" valor=" + ((double)range).ToString("0.##"));
    var toggle = e.GetCachedPropertyValue(TogglePattern.ToggleStateProperty, true);
    if (toggle is ToggleState) text.Append((ToggleState)toggle == ToggleState.On ? " ligado" : (ToggleState)toggle == ToggleState.Off ? " desligado" : " indefinido");
    var selected = e.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty, true);
    if (selected is bool && (bool)selected) text.Append(" selecionado");
    var expand = e.GetCachedPropertyValue(ExpandCollapsePattern.ExpandCollapseStateProperty, true);
    if (expand is ExpandCollapseState && (ExpandCollapseState)expand != ExpandCollapseState.LeafNode) text.Append((ExpandCollapseState)expand == ExpandCollapseState.Collapsed ? " recolhido" : " expandido");
    if (!c.IsEnabled) text.Append(" DESABILITADO");
    if (c.HasKeyboardFocus) text.Append(" [foco]");
    if (c.IsOffscreen) text.Append(" fora-da-tela");
    return text.ToString();
  }

  static bool Has(string text, string part) { return CultureInfo.InvariantCulture.CompareInfo.IndexOf(text, part, CompareOptions.OrdinalIgnoreCase) >= 0; }

  static int Count(AutomationElement e, int max) {
    var n = 1;
    foreach (AutomationElement child in e.CachedChildren) { if (n >= max) break; n += Count(child, max - n); }
    return n;
  }

  public string Tree(string filter) {
    app.Measure();
    var roots = Roots();
    // Chromium only makes the list of what it shows after it is asked for the first time.
    if (roots.Sum(r => Count(r, 12)) < 12) { Thread.Sleep(1000); roots = Roots(); }
    known.Clear();
    var text = new StringBuilder();
    int n = 0, hidden = 0;
    // A menu is in its own window and also inside of the one that opened it.
    var seen = new HashSet<string>();
    Action<AutomationElement, int> walk = null;
    walk = (e, depth) => {
      var id = e.GetCachedPropertyValue(AutomationElement.RuntimeIdProperty, true) as int[];
      if (id != null && !seen.Add(string.Join(".", id))) return;
      var c = e.Cached;
      var plain = c.Name.Length == 0 && c.AutomationId.Length == 0 && (c.ControlType == ControlType.Pane || c.ControlType == ControlType.Group || c.ControlType == ControlType.Custom);
      var told = Describe(e);
      var show = !plain && (filter == null || Has(told, filter));
      if (show && n >= MaxNodes) { hidden++; show = false; }
      if (show) {
        var name = "e" + ++n;
        known[name] = e;
        var r = c.BoundingRectangle;
        var where = "";
        if (!r.IsEmpty && !double.IsInfinity(r.X)) {
          var at = app.ToPicture(r.X, r.Y);
          where = " @" + at.X + "," + at.Y + " " + (r.Width / app.Scale).ToString("0") + "x" + (r.Height / app.Scale).ToString("0");
        }
        text.Append(' ', filter == null ? Math.Min(depth, 12) : 0).AppendLine("[" + name + "] " + told + where);
      }
      foreach (AutomationElement child in e.CachedChildren) walk(child, plain ? depth : depth + 1);
    };
    foreach (var root in roots) walk(root, 0);
    if (n == 0) return filter == null ? "Nenhum elemento acessível. O app pode desenhar a interface sozinho: use ui_screenshot e clique por coordenada." : "Nada com \"" + filter + "\".";
    if (hidden > 0) text.AppendLine("(+" + hidden + " elementos não listados; use o filtro)");
    return text.ToString();
  }

  Point Target(string id, double? x, double? y) {
    if (id == null) {
      if (x == null || y == null) throw new Failure("Informe ref ou x e y.");
      return app.ToScreen(x.Value, y.Value);
    }
    AutomationElement e;
    if (!known.TryGetValue(id, out e)) throw new Failure(id + " não existe na última árvore. Chame ui_tree de novo.");
    try {
      object scroll;
      if (e.Current.IsOffscreen && e.TryGetCurrentPattern(ScrollItemPattern.Pattern, out scroll)) { ((ScrollItemPattern)scroll).ScrollIntoView(); Thread.Sleep(200); }
      if (!e.Current.IsEnabled) throw new Failure(id + " está desabilitado.");
      var r = e.Current.BoundingRectangle;
      if (r.IsEmpty) throw new Failure(id + " não está visível na tela.");
      return new Point((int)(r.X + r.Width / 2), (int)(r.Y + r.Height / 2));
    } catch (ElementNotAvailableException) { throw new Failure(id + " sumiu da tela. Chame ui_tree de novo."); }
  }

  /// <summary>Never clicks on what is not of the app.</summary>
  void MoveTo(Point p) {
    app.Focus(app.Main());
    if (!app.Owns(Native.WindowFromPoint(new Native.POINT { X = p.X, Y = p.Y }))) throw new Failure("Esse ponto não está sobre uma janela do app (fora da tela ou coberto). Nada foi clicado.");
    if (!Native.SetCursorPos(p.X, p.Y)) throw new Failure("O Windows não deixou mover o mouse (tela bloqueada?).");
    Thread.Sleep(60);
  }

  public string Click(string id, double? x, double? y, bool right, bool twice) {
    MoveTo(Target(id, x, y));
    uint down = right ? 0x8u : 0x2u, up = right ? 0x10u : 0x4u;
    for (var i = 0; i < (twice ? 2 : 1); i++) { Native.Mouse(down); Thread.Sleep(30); Native.Mouse(up); Thread.Sleep(40); }
    Thread.Sleep(350);
    return "Clique feito. " + app.Interference() + Focused();
  }
  public string Hover(string id, double? x, double? y) { MoveTo(Target(id, x, y)); Thread.Sleep(900); return "Mouse parado sobre o ponto."; }
  public string Scroll(string id, double? x, double? y, string direction, int notches) {
    MoveTo(Target(id, x, y));
    for (var i = 0; i < notches; i++) {
      Native.Mouse(direction == "esquerda" || direction == "direita" ? 0x1000u : 0x800u, direction == "cima" || direction == "direita" ? 120 : -120);
      Thread.Sleep(30);
    }
    Thread.Sleep(300);
    return "Rolagem feita.";
  }

  /// <summary>
  /// By the formula of WCAG, between the most common colour and the one furthest from it. The edges of small
  /// letters are smoothed, so the real one may be a little higher.
  /// </summary>
  public string Contrast(string id, double? x, double? y, double? width, double? height) {
    using (var picture = app.Capture()) {
      Rectangle area;
      if (id != null) {
        Target(id, null, null);
        var r = known[id].Current.BoundingRectangle;
        area = new Rectangle((int)r.X - app.Origin.X, (int)r.Y - app.Origin.Y, (int)r.Width, (int)r.Height);
      } else if (x == null || y == null || width == null || height == null) throw new Failure("Informe ref ou x, y, largura e altura.");
      else area = new Rectangle((int)(x.Value * app.Scale), (int)(y.Value * app.Scale), (int)(width.Value * app.Scale), (int)(height.Value * app.Scale));
      area.Intersect(new Rectangle(0, 0, picture.Width, picture.Height));
      if (area.Width < 2 || area.Height < 2) throw new Failure("A região está fora da janela.");
      var count = new Dictionary<int, int>();
      for (var j = area.Top; j < area.Bottom; j++) {
        for (var i = area.Left; i < area.Right; i++) {
          var color = picture.GetPixel(i, j).ToArgb();
          int before;
          count.TryGetValue(color, out before);
          count[color] = before + 1;
        }
      }
      var back = Color.FromArgb(count.OrderByDescending(k => k.Value).First().Key);
      var fore = count.Where(k => k.Value >= 3).Select(k => Color.FromArgb(k.Key)).DefaultIfEmpty(back).OrderByDescending(c => Ratio(c, back)).First();
      return "Contraste " + Ratio(fore, back).ToString("0.00", CultureInfo.InvariantCulture) + ":1 (frente " + Hex(fore) + ", fundo " + Hex(back) + "). Mínimo: 4.5 para texto, 3 para texto grande e ícones.";
    }
  }
  static string Hex(Color c) { return "#" + c.R.ToString("X2") + c.G.ToString("X2") + c.B.ToString("X2"); }
  static double Part(byte v) { var s = v / 255.0; return s <= 0.04045 ? s / 12.92 : Math.Pow((s + 0.055) / 1.055, 2.4); }
  static double Light(Color c) { return 0.2126 * Part(c.R) + 0.7152 * Part(c.G) + 0.0722 * Part(c.B); }
  static double Ratio(Color a, Color b) { double x = Light(a), y = Light(b); return (Math.Max(x, y) + 0.05) / (Math.Min(x, y) + 0.05); }

  public string Type(string id, string text, bool clear) {
    if (id != null) Click(id, null, null, false, false);
    else app.Focus(app.Main());
    app.RequireForeground();
    if (clear) { Press(ParseCombo("ctrl+a")); Press(ParseCombo("delete")); }
    foreach (var c in text.Replace("\r\n", "\n")) {
      // Someone may take the front at any moment, and what is left is not for them.
      app.RequireForeground();
      if (c == '\n') Press(ParseCombo("enter")); else Native.Char(c);
      Thread.Sleep(8);
    }
    Thread.Sleep(250);
    return "Texto digitado. " + app.Interference() + Focused();
  }
  public string Keys(string keys, int times) {
    var combo = ParseCombo(keys);
    app.Focus(app.Main());
    for (var i = 0; i < times; i++) { app.RequireForeground(); Press(combo); Thread.Sleep(60); }
    Thread.Sleep(300);
    return "Teclas enviadas. " + app.Interference() + Focused();
  }

  static readonly Dictionary<string, ushort> Names = new Dictionary<string, ushort> {
    { "ctrl", 0x11 }, { "shift", 0x10 }, { "alt", 0x12 }, { "enter", 0x0D }, { "tab", 9 }, { "esc", 0x1B }, { "escape", 0x1B }, { "space", 0x20 }, { "espaco", 0x20 },
    { "backspace", 8 }, { "delete", 0x2E }, { "insert", 0x2D }, { "home", 0x24 }, { "end", 0x23 }, { "pageup", 0x21 }, { "pagedown", 0x22 },
    { "up", 0x26 }, { "down", 0x28 }, { "left", 0x25 }, { "right", 0x27 }, { "plus", 0xBB }, { "minus", 0xBD },
  };
  static List<ushort> ParseCombo(string combo) {
    var keys = new List<ushort>();
    foreach (var raw in combo.ToLowerInvariant().Split(new[] { '+' }, StringSplitOptions.RemoveEmptyEntries)) {
      var part = raw.Trim();
      ushort key;
      int f;
      if (Names.TryGetValue(part, out key)) keys.Add(key);
      else if (part.Length == 1 && part[0] < 128 && char.IsLetterOrDigit(part[0])) keys.Add(char.ToUpperInvariant(part[0]));
      else if (part.Length > 1 && part[0] == 'f' && int.TryParse(part.Substring(1), out f) && f >= 1 && f <= 24) keys.Add((ushort)(0x6F + f));
      // The Windows key is left out on purpose: it acts outside of the app.
      else throw new Failure("Tecla desconhecida ou não permitida: " + part);
    }
    if (keys.Count == 0) throw new Failure("Nenhuma tecla informada.");
    // Those that leave the app: alt+tab, alt+esc, ctrl+esc and ctrl+shift+esc.
    if ((keys.Contains(0x12) && (keys.Contains(9) || keys.Contains(0x1B))) || (keys.Contains(0x11) && keys.Contains(0x1B))) throw new Failure("Essa combinação age fora do app testado.");
    return keys;
  }
  static void Press(List<ushort> keys) {
    try { foreach (var key in keys) Native.Key(key, false); }
    finally { foreach (var key in Enumerable.Reverse(keys)) Native.Key(key, true); }
  }

  string Focused() {
    try {
      var focused = AutomationElement.FocusedElement;
      if (focused == null || !Native.AppProcesses().Contains(focused.Current.ProcessId)) return "O foco do teclado não está no app.";
      return "Foco em: " + Describe(focused.GetUpdatedCache(Cache(TreeScope.Element)));
    } catch (Exception error) { if (!IsGone(error)) throw; }
    return "Não foi possível ler o foco.";
  }

  public string Wait(string text, bool gone, int ms) {
    if (text == null) { Thread.Sleep(Math.Min(ms, 15000)); return "Espera concluída."; }
    var clock = Stopwatch.StartNew();
    while (true) {
      if (Roots().Any(r => Contains(r, text)) != gone) return (gone ? "Sumiu" : "Apareceu") + " em " + clock.ElapsedMilliseconds + " ms.";
      if (clock.ElapsedMilliseconds >= ms) throw new Failure("\"" + text + "\" " + (gone ? "continua na tela" : "não apareceu") + " depois de " + ms + " ms.");
      Thread.Sleep(200);
    }
  }
  static bool Contains(AutomationElement e, string text) {
    if (Has(e.Cached.Name, text) || Has(TextOf(e, ValuePattern.ValueProperty), text)) return true;
    foreach (AutomationElement child in e.CachedChildren) if (Contains(child, text)) return true;
    return false;
  }
}
