using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

/// <summary>Something the agent can act on: the message goes back to it.</summary>
class Failure : Exception { public Failure(string message) : base(message) { } }

static class Native {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; public int Width { get { return Right - Left; } } public int Height { get { return Bottom - Top; } } }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }

  // ---- Windows
  [DllImport("user32")] static extern bool GetClientRect(IntPtr window, out RECT rect);
  [DllImport("user32")] static extern bool ClientToScreen(IntPtr window, ref POINT point);
  /// <summary>What the program draws, without the title and the borders, which are drawn by Windows.</summary>
  public static RECT Content(IntPtr window) {
    RECT rect;
    GetClientRect(window, out rect);
    var corner = new POINT();
    ClientToScreen(window, ref corner);
    return new RECT { Left = corner.X, Top = corner.Y, Right = corner.X + rect.Right, Bottom = corner.Y + rect.Bottom };
  }
  public delegate bool EnumProc(IntPtr window, IntPtr value);
  [DllImport("user32")] public static extern bool EnumWindows(EnumProc callback, IntPtr value);
  [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint process);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder text, int size);
  [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("user32")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint message, IntPtr w, IntPtr l);
  [DllImport("user32")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32")] public static extern bool AttachThreadInput(uint from, uint to, bool attach);
  [DllImport("kernel32")] public static extern uint GetCurrentThreadId();
  [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out RECT r, int size);
  [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out int v, int size);

  public static string Title(IntPtr h) { var text = new StringBuilder(512); GetWindowText(h, text, 512); return text.ToString(); }
  public static bool IsCloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0; }
  public static int ProcessOf(IntPtr h) { uint process; GetWindowThreadProcessId(h, out process); return (int)process; }
  /// <summary>What is seen of a window, without the border that Windows does not draw.</summary>
  public static RECT Frame(IntPtr h) {
    RECT r;
    if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0 || r.Width <= 0) GetWindowRect(h, out r);
    return r;
  }

  // ---- Mouse and keyboard
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy, data; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mouse; [FieldOffset(0)] public KEYBDINPUT key; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }
  [DllImport("user32", SetLastError = true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
  [DllImport("user32")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32")] static extern uint MapVirtualKey(uint code, uint type);

  static void Send(INPUT input) {
    if (SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT))) != 1) throw new Failure("O Windows recusou a entrada (tela bloqueada ou app com privilégio maior).");
  }
  public static void Mouse(uint flags, int data = 0) {
    var input = new INPUT { type = 0 };
    input.u.mouse = new MOUSEINPUT { flags = flags, data = data };
    Send(input);
  }
  static readonly HashSet<ushort> Extended = new HashSet<ushort> { 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E };
  public static void Key(ushort vk, bool up) {
    var input = new INPUT { type = 1 };
    input.u.key = new KEYBDINPUT { vk = vk, scan = (ushort)MapVirtualKey(vk, 0), flags = (up ? 2u : 0) | (Extended.Contains(vk) ? 1u : 0) };
    Send(input);
  }
  public static void Char(char c) {
    foreach (var up in new[] { 0u, 2u }) {
      var input = new INPUT { type = 1 };
      input.u.key = new KEYBDINPUT { scan = c, flags = 4 | up };
      Send(input);
    }
  }

  // ---- The job: tells which processes are of the app, and leaves none of them behind
  [StructLayout(LayoutKind.Sequential)]
  struct JOBLIMIT {
    public long PerProcess, PerJob; public uint Flags; public UIntPtr Min, Max; public uint Active; public UIntPtr Affinity; public uint Priority, Scheduling;
    public ulong Io1, Io2, Io3, Io4, Io5, Io6; public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
  }
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref JOBLIMIT limit, int size);
  [DllImport("kernel32", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int kind, IntPtr buffer, int size, out int written);
  [DllImport("kernel32")] static extern IntPtr GetCurrentProcess();
  static IntPtr job;

  public static void EnterJob() {
    job = CreateJobObject(IntPtr.Zero, null);
    // Everything in it ends with this program.
    var limit = new JOBLIMIT { Flags = 0x2000 };
    if (job == IntPtr.Zero || !SetInformationJobObject(job, 9, ref limit, Marshal.SizeOf(typeof(JOBLIMIT))) || !AssignProcessToJobObject(job, GetCurrentProcess()))
      throw new InvalidOperationException("Não foi possível isolar os processos do teste (erro " + Marshal.GetLastWin32Error() + ").");
  }
  public static HashSet<int> AppProcesses() {
    const int size = 8 + 8 * 4096;
    var found = new HashSet<int>();
    var buffer = Marshal.AllocHGlobal(size);
    try {
      int written;
      if (!QueryInformationJobObject(job, 3, buffer, size, out written)) return found;
      var count = Marshal.ReadInt32(buffer, 4);
      for (var i = 0; i < count; i++) found.Add((int)Marshal.ReadIntPtr(buffer, 8 + i * IntPtr.Size));
      found.Remove(Process.GetCurrentProcess().Id);
      return found;
    } finally { Marshal.FreeHGlobal(buffer); }
  }
}
