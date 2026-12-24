using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

/// <summary>The calls to Windows, and nothing else.</summary>
static class Native {
  public delegate bool EachWindow(IntPtr window, IntPtr data);
  public delegate IntPtr Hook(int code, IntPtr kind, IntPtr data);

  [StructLayout(LayoutKind.Sequential)]
  public struct Rect {
    public int Left, Top, Right, Bottom;
    public int Width { get { return Right - Left; } }
    public int Height { get { return Bottom - Top; } }
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct Point { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)]
  public struct Placement {
    public int Length, Flags, Show;
    public Point Minimized, Maximized;
    public Rect Normal;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct Monitor { public int Size; public Rect Whole, Work; public uint Flags; }
  [StructLayout(LayoutKind.Sequential)]
  public struct Message { public IntPtr Window; public uint Kind; public IntPtr W, L; public uint Time; public Point At; }
  [StructLayout(LayoutKind.Sequential)]
  public struct KeyInput { public ushort Key, Scan; public uint Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Sequential)]
  public struct MouseInput { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Explicit)]
  public struct Either { [FieldOffset(0)] public KeyInput Key; [FieldOffset(0)] public MouseInput Mouse; }
  [StructLayout(LayoutKind.Sequential)]
  public struct Input { public uint Kind; public Either Data; }

  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EachWindow each, IntPtr data);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr window, uint which);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint which);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point point);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] public static extern IntPtr GetWindowLong(IntPtr window, int which);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr window, ref Point point);
  [DllImport("user32.dll")] public static extern bool GetWindowPlacement(IntPtr window, ref Placement placement);
  [DllImport("user32.dll")] public static extern bool SetWindowPlacement(IntPtr window, ref Placement placement);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int how);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint kind, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr monitor, ref Monitor info);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window, IntPtr canvas, uint flags);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point point);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern uint SendInput(uint count, Input[] inputs, int size);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] public static extern IntPtr SetWindowsHookEx(int kind, Hook hook, IntPtr module, uint thread);
  [DllImport("user32.dll")] public static extern bool UnhookWindowsHookEx(IntPtr hook);
  [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr kind, IntPtr data);
  [DllImport("user32.dll")] public static extern int GetMessage(out Message message, IntPtr window, uint from, uint to);
  [DllImport("user32.dll")] public static extern bool PostThreadMessage(uint thread, uint kind, IntPtr w, IntPtr l);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string name);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int which, out int value, int size);

  public static string TitleOf(IntPtr window) {
    var text = new StringBuilder(512);
    GetWindowText(window, text, text.Capacity);
    return text.ToString();
  }
  public static string ClassOf(IntPtr window) {
    var text = new StringBuilder(256);
    GetClassName(window, text, text.Capacity);
    return text.ToString();
  }
  public static uint ProcessOf(IntPtr window) {
    uint process;
    GetWindowThreadProcessId(window, out process);
    return process;
  }
  public static string ProgramOf(uint process) {
    var handle = OpenProcess(0x1000, false, process);
    if (handle == IntPtr.Zero) return "";
    try {
      var name = new StringBuilder(1024);
      var size = name.Capacity;
      return QueryFullProcessImageName(handle, 0, name, ref size) ? name.ToString() : "";
    } finally {
      CloseHandle(handle);
    }
  }
  /// <summary>Windows keeps some windows open and hides them, such as those of apps that were suspended.</summary>
  public static bool IsShown(IntPtr window) {
    int cloaked;
    return IsWindowVisible(window) && (DwmGetWindowAttribute(window, 14, out cloaked, 4) != 0 || cloaked == 0);
  }
  /// <summary>From the one in front to the one at the back.</summary>
  public static List<IntPtr> Windows() {
    var found = new List<IntPtr>();
    EnumWindows(delegate(IntPtr window, IntPtr data) { found.Add(window); return true; }, IntPtr.Zero);
    return found;
  }
  public static Rect RectOf(IntPtr window) {
    Rect rect;
    GetWindowRect(window, out rect);
    return rect;
  }
  /// <summary>Where the content of a window is on the screen, without its title and borders.</summary>
  public static Rect ContentOf(IntPtr window) {
    Rect rect;
    GetClientRect(window, out rect);
    var corner = new Point();
    ClientToScreen(window, ref corner);
    return new Rect { Left = corner.X, Top = corner.Y, Right = corner.X + rect.Right, Bottom = corner.Y + rect.Bottom };
  }
}
