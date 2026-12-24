using System;
using System.Collections.Generic;
using System.Threading;
using UIA;

/// <summary>What the program tells to those who cannot see it, which is also how it is measured and driven.</summary>
class Elements {
  const int Most = 5000;
  /// <summary>Asking for the font of a text is another trip to the program.</summary>
  const int MostFonts = 400;
  static readonly int[] Properties = { 30001, 30003, 30005, 30008, 30009, 30010, 30011, 30012, 30019, 30022, 30024, 30101, 30028, 30031, 30035, 30036, 30037, 30040, 30041, 30043, 30046, 30070, 30079, 30086, 30173 };
  static readonly string[] Kinds = { "button", "calendar", "checkbox", "combobox", "edit", "link", "image", "listitem", "list", "menu", "menubar", "menuitem", "progress", "radio", "scrollbar", "slider", "spinner", "statusbar", "tabs", "tab", "text", "toolbar", "tooltip", "tree", "treeitem", "custom", "group", "thumb", "grid", "dataitem", "document", "splitbutton", "window", "pane", "header", "headeritem", "table", "titlebar", "separator", "semanticzoom", "appbar" };

  readonly CUIAutomation8 automation = new CUIAutomation8();
  /// <summary>Those of the last look, by the number they were given.</summary>
  readonly List<IUIAutomationElement> known = new List<IUIAutomationElement>();
  public bool Full { get; private set; }

  public Elements() {
    var limits = (IUIAutomation2)automation;
    limits.ConnectionTimeout = 5000;
    limits.TransactionTimeout = 15000;
  }

  IUIAutomationCacheRequest Request(TreeScope scope) {
    var request = automation.CreateCacheRequest();
    foreach (var property in Properties) request.AddProperty(property);
    request.TreeScope = scope;
    request.TreeFilter = automation.ControlViewCondition;
    return request;
  }
  static object Of(IUIAutomationElement element, int property) {
    try { return element.GetCachedPropertyValueEx(property, 1); } catch { return null; }
  }
  static bool Is(IUIAutomationElement element, int property) { var value = Of(element, property); return value is bool && (bool)value; }
  static string Text(IUIAutomationElement element, int property, int size) {
    var text = Of(element, property) as string ?? "";
    return text.Length > size ? text.Substring(0, size) : text;
  }
  static int Number(IUIAutomationElement element, int property) { var value = Of(element, property); return value is int ? (int)value : -1; }
  /// <summary>Asked for one by one, so that nobody ever asks for the content of a password.</summary>
  static string ValueOf(IUIAutomationElement element) {
    if (Is(element, 30019) || !Is(element, 30043)) return "";
    try {
      var text = element.GetCurrentPropertyValue(30045) as string ?? "";
      return text.Length > 1000 ? text.Substring(0, 1000) : text;
    } catch { return ""; }
  }
  /// <summary>Older programs give the number of the window of each control, which is another every time they open.</summary>
  static string IdOf(IUIAutomationElement element) {
    var id = Text(element, 30011, 100);
    long number;
    return long.TryParse(id, out number) ? "" : id;
  }
  static string KindOf(IUIAutomationElement element) {
    var at = Number(element, 30003) - 50000;
    return at >= 0 && at < Kinds.Length ? Kinds[at] : "custom";
  }

  /// <summary>Everything in these windows, each one after what it is inside of.</summary>
  public List<Dictionary<string, object>> Read(List<IntPtr> windows, Native.Rect frame, double scale) {
    known.Clear();
    Full = false;
    var found = new List<Dictionary<string, object>>();
    var fonts = 0;
    foreach (var window in windows) {
      IUIAutomationElement root;
      try { root = automation.ElementFromHandleBuildCache(window, Request(TreeScope.TreeScope_Subtree)); } catch { continue; }
      Visit(root, -1, windows.IndexOf(window), "", 0, found, frame, scale, ref fonts);
    }
    return found;
  }

  void Visit(IUIAutomationElement element, int parent, int layer, string path, int depth, List<Dictionary<string, object>> found, Native.Rect frame, double scale, ref int fonts) {
    if (found.Count >= Most || depth > 200) { Full = true; return; }
    var kind = KindOf(element);
    var rect = element.CachedBoundingRectangle;
    var secret = Is(element, 30019);
    var id = IdOf(element);
    var here = path + (id == "" ? "" : "#" + id.Replace('/', '_'));
    var at = found.Count;
    var values = new Dictionary<string, object> {
      { "id", at }, { "parent", parent }, { "layer", layer }, { "kind", kind }, { "name", Text(element, 30005, 1000) }, { "path", here.Length > 1500 ? here.Substring(here.Length - 1500) : here },
      { "x", (rect.left - frame.Left) / scale }, { "y", (rect.top - frame.Top) / scale }, { "width", (rect.right - rect.left) / scale }, { "height", (rect.bottom - rect.top) / scale },
      { "enabled", Is(element, 30010) }, { "focusable", Is(element, 30009) }, { "focused", Is(element, 30008) }, { "hidden", Is(element, 30022) }, { "secret", secret },
      { "className", Text(element, 30012, 100) }, { "framework", Text(element, 30024, 40) }, { "role", Text(element, 30101, 60) },
      { "value", ValueOf(element) }, { "writable", Is(element, 30043) && !Is(element, 30046) },
      { "invoke", Is(element, 30031) }, { "expand", Is(element, 30028) ? Number(element, 30070) : -1 }, { "toggle", Is(element, 30041) ? Number(element, 30086) : -1 },
      { "selectable", Is(element, 30036) }, { "selected", Is(element, 30036) && Is(element, 30079) }, { "level", Math.Max(0, Number(element, 30173) - 80050) },
    };
    if (Is(element, 30040) && fonts < MostFonts && !Is(element, 30022) && (kind == "text" || kind == "edit" || kind == "document")) {
      fonts++;
      var font = FontOf(element);
      if (font != null) values["font"] = font;
    }
    found.Add(values);
    known.Add(element);
    var children = element.GetCachedChildren();
    if (children == null) return;
    var count = new Dictionary<string, int>();
    for (var index = 0; index < children.Length; index++) {
      var child = children.GetElement(index);
      var name = KindOf(child);
      int seen;
      count.TryGetValue(name, out seen);
      count[name] = seen + 1;
      Visit(child, at, layer, here + "/" + name + seen, depth + 1, found, frame, scale, ref fonts);
    }
  }

  /// <summary>Few programs tell it, and never all of it.</summary>
  static Dictionary<string, object> FontOf(IUIAutomationElement element) {
    try {
      var range = ((IUIAutomationTextPattern)element.GetCurrentPattern(10014)).DocumentRange;
      var name = range.GetAttributeValue(40005) as string;
      var size = range.GetAttributeValue(40006);
      if (string.IsNullOrEmpty(name) || !(size is double)) return null;
      var weight = range.GetAttributeValue(40007);
      var italic = range.GetAttributeValue(40014);
      return new Dictionary<string, object> { { "family", name.Length > 100 ? name.Substring(0, 100) : name }, { "size", (double)size * 96 / 72 }, { "weight", weight is int ? (int)weight : 0 }, { "italic", italic is bool && (bool)italic } };
    } catch {
      return null;
    }
  }

  public Dictionary<string, object> Under(Native.Point point, Native.Rect frame, double scale) { return Alone(automation.ElementFromPointBuildCache(new tagPOINT { x = point.X, y = point.Y }, Request(TreeScope.TreeScope_Element)), frame, scale); }
  public Dictionary<string, object> Focused(Native.Rect frame, double scale) { return Alone(automation.GetFocusedElementBuildCache(Request(TreeScope.TreeScope_Element)), frame, scale); }

  /// <summary>One element, or the control it is part of. Its path is made of those around it, the same way as in `Visit`.</summary>
  Dictionary<string, object> Alone(IUIAutomationElement element, Native.Rect frame, double scale) {
    var walker = automation.ControlViewWalker;
    var request = Request(TreeScope.TreeScope_Element);
    for (var step = 0; step < 4 && !IsControl(element); step++) {
      var above = walker.GetParentElementBuildCache(element, request);
      if (above == null) break;
      if (IsControl(above)) { element = above; break; }
      if (step == 3) break;
    }
    var rect = element.CachedBoundingRectangle;
    var secret = Is(element, 30019);
    return new Dictionary<string, object> {
      { "key", KeyOf(element) }, { "process", element.CurrentProcessId }, { "kind", KindOf(element) }, { "name", Text(element, 30005, 1000) }, { "role", Text(element, 30101, 60) }, { "path", PathOf(element, walker, request) }, { "secret", secret }, { "value", ValueOf(element) },
      { "writable", Is(element, 30043) && !Is(element, 30046) }, { "x", ((rect.left + rect.right) / 2.0 - frame.Left) / scale }, { "y", ((rect.top + rect.bottom) / 2.0 - frame.Top) / scale },
    };
  }
  /// <summary>Tells a control from the others for as long as it exists.</summary>
  static string KeyOf(IUIAutomationElement element) {
    var parts = new List<string>();
    foreach (var part in element.GetRuntimeId()) parts.Add(part.ToString());
    return string.Join(".", parts);
  }

  /// <summary>The key of what has the focus.</summary>
  public string Focus() { return KeyOf(automation.GetFocusedElement()); }

  /// <summary>What is written in each field of these windows, but for passwords, which are not even asked for.</summary>
  public Dictionary<string, string> Fields(List<IntPtr> windows) {
    var wanted = automation.CreateAndCondition(automation.CreatePropertyCondition(30043, true), automation.CreateAndCondition(automation.CreatePropertyCondition(30046, false), automation.CreatePropertyCondition(30019, false)));
    var found = new Dictionary<string, string>();
    foreach (var window in windows) {
      try {
        var all = automation.ElementFromHandle(window).FindAllBuildCache(TreeScope.TreeScope_Subtree, wanted, Request(TreeScope.TreeScope_Element));
        for (var at = 0; at < all.Length && found.Count < 500; at++) found[KeyOf(all.GetElement(at))] = ValueOf(all.GetElement(at));
      } catch {
        // The window has closed.
      }
    }
    return found;
  }

  static bool IsControl(IUIAutomationElement element) { return Is(element, 30031) || Is(element, 30041) || Is(element, 30036) || Is(element, 30028) || (Is(element, 30043) && !Is(element, 30046)); }

  string PathOf(IUIAutomationElement element, IUIAutomationTreeWalker walker, IUIAutomationCacheRequest request) {
    var parts = new List<string>();
    for (var here = element; here != null && parts.Count < 100;) {
      var id = IdOf(here);
      var own = id == "" ? "" : "#" + id.Replace('/', '_');
      var above = walker.GetParentElementBuildCache(here, request);
      if (above == null || automation.CompareElements(above, automation.GetRootElement()) != 0) { parts.Add(own); break; }
      var kind = KindOf(here);
      var before = 0;
      for (var other = walker.GetPreviousSiblingElementBuildCache(here, request); other != null && before < 1000; other = walker.GetPreviousSiblingElementBuildCache(other, request)) if (KindOf(other) == kind) before++;
      parts.Add("/" + kind + before + own);
      here = above;
    }
    parts.Reverse();
    var path = string.Concat(parts);
    return path.Length > 1500 ? path.Substring(path.Length - 1500) : path;
  }

  IUIAutomationElement Known(int id) {
    if (id < 0 || id >= known.Count) throw new Failure("Esse elemento não está mais na tela.");
    return known[id];
  }
  static T Pattern<T>(IUIAutomationElement element, int id) where T : class {
    try { return element.GetCurrentPattern(id) as T; } catch { return null; }
  }

  /// <summary>
  /// A button that opens a dialog can keep whoever pressed it waiting until the dialog closes, so
  /// nobody waits for long.
  /// </summary>
  static void Ask(Action action) {
    Exception failure = null;
    var thread = new Thread(delegate() { try { action(); } catch (Exception error) { failure = error; } });
    thread.IsBackground = true;
    thread.SetApartmentState(ApartmentState.MTA);
    thread.Start();
    if (thread.Join(1500) && failure != null) throw new Failure("A aplicação recusou a ação. " + failure.Message);
  }

  /// <summary>Uses the element the way a screen reader does, which moves no mouse. false when it cannot be used like that.</summary>
  public bool Click(int id) {
    var element = Known(id);
    for (var step = 0; step < 3 && element != null; step++) {
      if (element.CurrentIsEnabled == 0) throw new Failure("Está desativado.");
      var kind = element.CurrentControlType;
      // In older programs what a button does runs while whoever pressed it waits, and nothing answers until it
      // ends. This message is only left there.
      var window = element.CurrentNativeWindowHandle;
      if (window != IntPtr.Zero && (kind == 50000 || kind == 50002 || kind == 50013) && Native.ClassOf(window).IndexOf("BUTTON", StringComparison.OrdinalIgnoreCase) >= 0) {
        Native.PostMessage(window, 0xF5, IntPtr.Zero, IntPtr.Zero);
        return true;
      }
      var expand = Pattern<IUIAutomationExpandCollapsePattern>(element, 10005);
      // A menu that has others inside opens. One at the end does what it says.
      if (expand != null && expand.CurrentExpandCollapseState != ExpandCollapseState.ExpandCollapseState_LeafNode && (kind == 50011 || kind == 50003)) {
        Ask(delegate { if (expand.CurrentExpandCollapseState == ExpandCollapseState.ExpandCollapseState_Expanded) expand.Collapse(); else expand.Expand(); });
        return true;
      }
      var toggle = Pattern<IUIAutomationTogglePattern>(element, 10015);
      if (toggle != null) { Ask(toggle.Toggle); return true; }
      var item = Pattern<IUIAutomationSelectionItemPattern>(element, 10010);
      if (item != null && kind != 50000) { Ask(item.Select); return true; }
      var invoke = Pattern<IUIAutomationInvokePattern>(element, 10000);
      if (invoke != null) { Ask(invoke.Invoke); return true; }
      if (expand != null) { Ask(delegate { if (expand.CurrentExpandCollapseState == ExpandCollapseState.ExpandCollapseState_Expanded) expand.Collapse(); else expand.Expand(); }); return true; }
      element = automation.ControlViewWalker.GetParentElement(element);
      if (element == null || element.CurrentControlType == 50032 || element.CurrentControlType == 50033) return false;
    }
    return false;
  }

  public bool Write(int id, string text) {
    var element = Known(id);
    if (element.CurrentIsPassword != 0) throw new Failure("Senhas são digitadas só pelo usuário.");
    var value = Pattern<IUIAutomationValuePattern>(element, 10002);
    if (value == null || value.CurrentIsReadOnly != 0) return false;
    Ask(delegate { value.SetValue(text); });
    return true;
  }

  public bool Focus(int id) {
    var element = Known(id);
    try { element.SetFocus(); } catch { return false; }
    return element.CurrentHasKeyboardFocus != 0;
  }
  public bool IsSecret(int id) { return Known(id).CurrentIsPassword != 0; }

  public Native.Point MiddleOf(int id) {
    var rect = Known(id).CurrentBoundingRectangle;
    return new Native.Point { X = (rect.left + rect.right) / 2, Y = (rect.top + rect.bottom) / 2 };
  }
  /// <summary>Whether what is at a point is this element, part of it or what it is part of.</summary>
  public bool IsAt(int id, Native.Point at) {
    var wanted = Known(id);
    var there = automation.ElementFromPoint(new tagPOINT { x = at.X, y = at.Y });
    return Holds(wanted, there) || Holds(there, wanted);
  }
  bool Holds(IUIAutomationElement outer, IUIAutomationElement inner) {
    for (var step = 0; inner != null && step < 30; step++) {
      if (automation.CompareElements(outer, inner) != 0) return true;
      inner = automation.RawViewWalker.GetParentElement(inner);
    }
    return false;
  }

  public void Show(int id) {
    var scroll = Pattern<IUIAutomationScrollItemPattern>(Known(id), 10017);
    if (scroll != null) try { scroll.ScrollIntoView(); } catch { }
  }

  /// <summary>Opens the list, picks the option and closes it.</summary>
  public bool Choose(int id, string option) {
    var element = Known(id);
    var expand = Pattern<IUIAutomationExpandCollapsePattern>(element, 10005);
    if (expand != null) { Ask(expand.Expand); Thread.Sleep(200); }
    try {
      var named = automation.CreatePropertyCondition(30005, option);
      IUIAutomationElement found = null;
      for (var left = 10; left > 0 && found == null; left--) {
        found = element.FindFirst(TreeScope.TreeScope_Descendants, named);
        if (found == null) Thread.Sleep(100);
      }
      for (var step = 0; found != null && step < 3; step++) {
        var item = Pattern<IUIAutomationSelectionItemPattern>(found, 10010);
        if (item != null) { Ask(item.Select); return true; }
        found = automation.ControlViewWalker.GetParentElement(found);
      }
      return Write(id, option);
    } finally {
      if (expand != null) try { Ask(expand.Collapse); } catch { }
    }
  }

  public string[] Options(int id) {
    var element = Known(id);
    var items = element.FindAll(TreeScope.TreeScope_Descendants, automation.CreatePropertyCondition(30003, 50007));
    var names = new List<string>();
    for (var at = 0; at < items.Length && at < 50; at++) names.Add(items.GetElement(at).CurrentName ?? "");
    return names.ToArray();
  }

  /// <summary>Scrolls the biggest thing that can be scrolled to a position in pixels.</summary>
  public bool Scroll(IntPtr window, double y) {
    var root = automation.ElementFromHandle(window);
    var all = root.FindAll(TreeScope.TreeScope_Subtree, automation.CreatePropertyCondition(30034, true));
    IUIAutomationElement best = null;
    double size = 0;
    for (var at = 0; at < all.Length; at++) {
      var element = all.GetElement(at);
      var scrolls = Pattern<IUIAutomationScrollPattern>(element, 10004);
      if (scrolls == null || scrolls.CurrentVerticallyScrollable == 0) continue;
      var rect = element.CurrentBoundingRectangle;
      var area = (double)(rect.right - rect.left) * (rect.bottom - rect.top);
      if (area > size) { size = area; best = element; }
    }
    if (best == null) return false;
    var pattern = Pattern<IUIAutomationScrollPattern>(best, 10004);
    var shown = best.CurrentBoundingRectangle.bottom - best.CurrentBoundingRectangle.top;
    var left = shown / (pattern.CurrentVerticalViewSize / 100) - shown;
    pattern.SetScrollPercent(-1, left <= 0 ? 0 : Math.Min(100, Math.Max(0, y / left * 100)));
    return true;
  }
}
