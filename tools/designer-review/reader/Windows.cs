using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;

/// <summary>The program under review: which of its windows is being looked at, its size and its picture.</summary>
class Subject {
  const uint NoSize = 1, NoMove = 2, NoOrder = 4, NoActivate = 0x10;
  public readonly uint Process;
  public IntPtr Window { get; private set; }
  Native.Placement before;
  IntPtr changed = IntPtr.Zero;

  public Subject(IntPtr window) {
    if (!Native.IsWindow(window)) throw new Failure("A janela da aplicação foi fechada.");
    Window = window;
    Process = Native.ProcessOf(window);
  }

  public bool Owns(IntPtr window) { return window != IntPtr.Zero && Native.ProcessOf(window) == Process; }

  /// <summary>Whether a person would call it a window of the program, and not a menu or a tip.</summary>
  public static bool IsMain(IntPtr window) {
    if (!Native.IsShown(window) || Native.TitleOf(window) == "") return false;
    // One that nobody sees only keeps it out of the taskbar.
    var owner = Native.GetWindow(window, 4);
    if (owner != IntPtr.Zero && Native.IsShown(owner)) return false;
    var style = Native.GetWindowLong(window, -20).ToInt64();
    return (style & 0x80) == 0 || (style & 0x40000) != 0;
  }
  public List<IntPtr> Mains() {
    return Native.Windows().FindAll(delegate(IntPtr window) { return Owns(window) && IsMain(window); });
  }

  /// <summary>After something was done, the program may have gone on in another window.</summary>
  public void Follow(List<IntPtr> known) {
    foreach (var window in Mains()) {
      if (known.Contains(window)) continue;
      Restore();
      Window = window;
      return;
    }
    if (Native.IsWindow(Window) && Native.IsShown(Window)) return;
    var left = Mains();
    if (left.Count == 0) throw new Failure("A janela da aplicação foi fechada.");
    changed = IntPtr.Zero;
    Window = left[0];
  }

  /// <summary>
  /// The window, and what the program has on top of it: menus, lists and dialogs are windows of their own.
  /// From the back to the front.
  /// </summary>
  public List<IntPtr> Layers() {
    var layers = new List<IntPtr>();
    var place = Native.RectOf(Window);
    foreach (var window in Native.Windows()) {
      if (window == Window) break;
      if (!Owns(window) || !Native.IsShown(window) || IsMain(window)) continue;
      var rect = Native.RectOf(window);
      if (rect.Width < 2 || rect.Height < 2 || rect.Left >= place.Right || rect.Right <= place.Left || rect.Top >= place.Bottom || rect.Bottom <= place.Top) continue;
      layers.Add(window);
    }
    layers.Reverse();
    layers.Insert(0, Window);
    return layers;
  }

  public double Scale { get { return Math.Max(1, Native.GetDpiForWindow(Window) / 96.0); } }

  /// <summary>Gives the content of the window a size, without taking the focus from what the user is doing.</summary>
  public void Fit(int width, int height, bool whole) {
    if (changed != Window) {
      before = new Native.Placement { Length = Marshal.SizeOf(typeof(Native.Placement)) };
      Native.GetWindowPlacement(Window, ref before);
      changed = Window;
    }
    if (Native.IsIconic(Window) || Native.IsZoomed(Window)) {
      Native.ShowWindow(Window, 4);
      Thread.Sleep(250);
    }
    for (var attempt = 0; attempt < 2; attempt++) {
      var outer = Native.RectOf(Window);
      var inner = whole ? Visible(Window) : Native.ContentOf(Window);
      var size = new Size((int)Math.Round(width * Scale) + outer.Width - inner.Width, (int)Math.Round(height * Scale) + outer.Height - inner.Height);
      var info = new Native.Monitor { Size = Marshal.SizeOf(typeof(Native.Monitor)) };
      Native.GetMonitorInfo(Native.MonitorFromWindow(Window, 2), ref info);
      // Out of the screen, a program may stop drawing itself.
      var x = Math.Max(info.Work.Left, Math.Min(outer.Left, info.Work.Right - size.Width));
      var y = Math.Max(info.Work.Top, Math.Min(outer.Top, info.Work.Bottom - size.Height));
      if (outer.Width == size.Width && outer.Height == size.Height && outer.Left == x && outer.Top == y) break;
      Native.SetWindowPos(Window, IntPtr.Zero, x, y, size.Width, size.Height, NoOrder | NoActivate);
      Thread.Sleep(150);
    }
  }

  /// <summary>Puts the window back as the user had it.</summary>
  public void Restore() {
    if (changed == IntPtr.Zero) return;
    if (Native.IsWindow(changed)) {
      if (before.Show == 1) before.Show = 4;
      if (before.Show == 2) before.Show = 7;
      Native.SetWindowPlacement(changed, ref before);
    }
    changed = IntPtr.Zero;
  }

  /// <summary>To the front of the others, still without the focus.</summary>
  public void Raise() { Native.SetWindowPos(Window, IntPtr.Zero, 0, 0, 0, 0, NoSize | NoMove | NoActivate); }

  /// <summary>Keys and the mouse go to whatever is in front, so this has to be certain.</summary>
  public void Front() {
    if (Owns(Native.GetForegroundWindow())) return;
    Native.SetForegroundWindow(Window);
    if (!Owns(Native.GetForegroundWindow())) {
      // Windows only lets go of the front to a program that just had something typed into it.
      Keyboard.Tap(0x12);
      Native.SetForegroundWindow(Window);
    }
    for (var left = 20; left > 0; left--) {
      if (Owns(Native.GetForegroundWindow())) return;
      Thread.Sleep(50);
    }
    throw new Failure("O Windows não deixou a janela da aplicação vir para a frente. Clique nela e tente de novo.");
  }

  /// <summary>Windows counts as part of a window a margin that nobody sees.</summary>
  public static Native.Rect Visible(IntPtr window) {
    Native.Rect rect;
    return DwmGetWindowAttribute(window, 9, out rect, 16) == 0 ? rect : Native.RectOf(window);
  }
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int which, out Native.Rect rect, int size);

  public Native.Rect Frame(bool whole) { return whole ? Visible(Window) : Native.ContentOf(Window); }

  /// <summary>What is in the window, even with others in front of it.</summary>
  public Bitmap Picture(bool whole) {
    if (!Native.IsWindow(Window)) throw new Failure("A janela da aplicação foi fechada.");
    if (Native.IsIconic(Window)) {
      Native.ShowWindow(Window, 4);
      Thread.Sleep(300);
    }
    var frame = Frame(whole);
    if (frame.Width < 1 || frame.Height < 1) throw new Failure("A janela da aplicação não tem tamanho para ser vista.");
    var sheet = new Bitmap(frame.Width, frame.Height, PixelFormat.Format32bppRgb);
    using (var paint = Graphics.FromImage(sheet)) {
      foreach (var layer in Layers()) {
        var rect = Native.RectOf(layer);
        var seen = Visible(layer);
        if (rect.Width < 1 || rect.Height < 1) continue;
        using (var part = new Bitmap(rect.Width, rect.Height, PixelFormat.Format32bppRgb)) {
          using (var canvas = Graphics.FromImage(part)) {
            var handle = canvas.GetHdc();
            var done = Native.PrintWindow(layer, handle, 2);
            canvas.ReleaseHdc(handle);
            // Never from the screen: what is there may be of another program.
            if (!done) throw new Failure("O Windows não deixou ver a janela da aplicação.");
          }
          // Only what is seen of it: the margin around would come out black.
          var piece = new Rectangle(seen.Left - rect.Left, seen.Top - rect.Top, seen.Width, seen.Height);
          paint.DrawImage(part, new Rectangle(seen.Left - frame.Left, seen.Top - frame.Top, seen.Width, seen.Height), piece, GraphicsUnit.Pixel);
        }
      }
    }
    return sheet;
  }

  /// <summary>Waits until the program stops moving. A blinking cursor does not count.</summary>
  public bool Settle(int limit, bool whole) {
    byte[] last = null;
    var quiet = 0;
    for (var end = Environment.TickCount + limit; Environment.TickCount - end < 0; Thread.Sleep(100)) {
      if (!Native.IsWindow(Window)) return true;
      byte[] now;
      using (var picture = Picture(whole)) now = Bytes(picture);
      quiet = last != null && AreAlike(last, now) ? quiet + 1 : 0;
      if (quiet == 2) return true;
      last = now;
    }
    return false;
  }
  static bool AreAlike(byte[] a, byte[] b) {
    if (a.Length != b.Length) return false;
    var changed = 0;
    for (var at = 0; at < a.Length; at += 4) if ((a[at] != b[at] || a[at + 1] != b[at + 1] || a[at + 2] != b[at + 2]) && ++changed > 60) return false;
    return true;
  }
  public static byte[] Bytes(Bitmap picture) {
    var data = picture.LockBits(new Rectangle(Point.Empty, picture.Size), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
    try {
      var bytes = new byte[data.Stride * data.Height];
      Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
      return bytes;
    } finally {
      picture.UnlockBits(data);
    }
  }
}

class Failure : Exception { public Failure(string message) : base(message) { } }

static class Keyboard {
  static void Send(ushort key, ushort letter, uint flags) {
    var input = new Native.Input { Kind = 1 };
    input.Data.Key = new Native.KeyInput { Key = key, Scan = letter, Flags = flags };
    Native.SendInput(1, new[] { input }, Marshal.SizeOf(typeof(Native.Input)));
  }
  public static void Tap(ushort key) { Send(key, 0, 0); Send(key, 0, 2); }
  public static void SelectAll() { Send(0x11, 0, 0); Tap(0x41); Send(0x11, 0, 2); }
  public static void Write(string text) { foreach (var letter in text) { Send(0, letter, 4); Send(0, letter, 6); } }
}

static class Mouse {
  public static void Move(int x, int y) { Native.SetCursorPos(x, y); }
  public static void Click(int x, int y) {
    Native.Point before;
    Native.GetCursorPos(out before);
    Native.SetCursorPos(x, y);
    Thread.Sleep(30);
    foreach (var flags in new uint[] { 2, 4 }) {
      var input = new Native.Input { Kind = 0 };
      input.Data.Mouse = new Native.MouseInput { Flags = flags };
      Native.SendInput(1, new[] { input }, Marshal.SizeOf(typeof(Native.Input)));
    }
    Thread.Sleep(30);
    Native.SetCursorPos(before.X, before.Y);
  }
}
