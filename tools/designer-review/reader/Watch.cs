using System;
using System.Collections.Generic;
using System.Threading;

/// <summary>
/// Follows what the user does in the program, to repeat it later. What is typed is read from the field,
/// and never from the keyboard: this cannot see a password, nor what is typed anywhere else.
/// </summary>
class Watch {
  readonly Subject subject;
  readonly bool whole;
  readonly Action<Dictionary<string, object>> tell;
  readonly Queue<Native.Point> clicks = new Queue<Native.Point>();
  readonly Native.Hook hook;
  readonly Thread listening, looking;
  /// <summary>What was written in each field the last time, and the one the user is in.</summary>
  readonly Dictionary<string, string> values = new Dictionary<string, string>();
  readonly CountdownEvent ready = new CountdownEvent(2);
  string field;
  volatile bool ended;
  uint thread;

  public Watch(Subject subject, bool whole, Action<Dictionary<string, object>> tell) {
    this.subject = subject;
    this.whole = whole;
    this.tell = tell;
    // Kept, or it would be collected while Windows still calls it.
    hook = OnMouse;
    listening = new Thread(Listen) { IsBackground = true };
    looking = new Thread(Look) { IsBackground = true };
    looking.SetApartmentState(ApartmentState.MTA);
    listening.Start();
    looking.Start();
    // The user is only told to begin when nothing can be missed. The program may still take long to answer.
    ready.Wait(10000);
  }

  void Listen() {
    thread = Native.GetCurrentThreadId();
    var set = Native.SetWindowsHookEx(14, hook, Native.GetModuleHandle(null), 0);
    ready.Signal();
    Native.Message message;
    while (!ended && Native.GetMessage(out message, IntPtr.Zero, 0, 0) > 0) { }
    Native.UnhookWindowsHookEx(set);
  }

  IntPtr OnMouse(int code, IntPtr kind, IntPtr data) {
    if (code >= 0 && kind.ToInt32() == 0x201) {
      var at = (Native.Point)System.Runtime.InteropServices.Marshal.PtrToStructure(data, typeof(Native.Point));
      if (subject.Owns(Native.WindowFromPoint(at))) lock (clicks) clicks.Enqueue(at);
    }
    return Native.CallNextHookEx(IntPtr.Zero, code, kind, data);
  }

  void Look() {
    var elements = new Elements();
    var keys = new Dictionary<int, string> { { 0x0D, "Enter" }, { 0x1B, "Escape" }, { 0x26, "ArrowUp" }, { 0x28, "ArrowDown" } };
    var windows = new List<IntPtr>();
    var next = System.Diagnostics.Stopwatch.StartNew();
    long rest = 500;
    try { windows = Windows(); Learn(elements, windows, false); } catch { } finally { ready.Signal(); }
    foreach (var key in keys.Keys) Native.GetAsyncKeyState(key);
    // Once more after the end, for the last thing done.
    for (var last = false; !last;) {
      last = ended;
      try {
        var frame = subject.Frame(whole);
        var now = Windows();
        // What a new window brings filled in was not typed by the user.
        if (string.Join(",", now) != string.Join(",", windows)) { windows = now; Learn(elements, windows, false); }
        // First what was typed, which came before the click that left the field.
        if (subject.Owns(Native.GetForegroundWindow())) {
          var focused = elements.Focused(frame, subject.Scale);
          if ((int)focused["process"] == subject.Process && (bool)focused["writable"]) Note(focused);
          else field = null;
          foreach (var key in keys) if ((Native.GetAsyncKeyState(key.Key) & 1) != 0) tell(new Dictionary<string, object> { { "do", "press" }, { "key", key.Value } });
        }
        while (true) {
          Native.Point at;
          lock (clicks) { if (clicks.Count == 0) break; at = clicks.Dequeue(); }
          var under = elements.Under(at, frame, subject.Scale);
          if ((int)under["process"] != subject.Process) continue;
          // The user may have typed there and left it already, when the program is slow to answer.
          if ((bool)under["writable"] && (string)under["kind"] == "edit") Note(under);
          else Tell("click", under);
        }
        if (next.ElapsedMilliseconds >= rest) {
          next.Restart();
          Learn(elements, windows, true);
          // A program with many fields is not kept busy with this.
          rest = Math.Max(500, next.ElapsedMilliseconds * 5);
        }
      } catch {
        // What was there is gone already.
      }
      if (!last) Thread.Sleep(40);
    }
  }

  List<IntPtr> Windows() {
    var all = new List<IntPtr>(subject.Layers());
    if (!all.Contains(subject.Window)) all.Add(subject.Window);
    return all;
  }

  /// <summary>
  /// Keeps what is written in the fields, to know later what the user changed. With `again`, also what the
  /// program itself changed since the last time, but never in the field that the user is in.
  /// </summary>
  void Learn(Elements elements, List<IntPtr> windows, bool again) {
    var found = elements.Fields(windows);
    // Asked after reading: the user may have gone to another field, and typed there, in the meantime.
    var now = again ? elements.Focus() : null;
    if (again) lock (clicks) if (clicks.Count > 0) return;
    foreach (var one in found) if (!values.ContainsKey(one.Key) || (again && one.Key != field && one.Key != now)) values[one.Key] = one.Value;
  }

  /// <summary>A field that the user is in, or was.</summary>
  void Note(Dictionary<string, object> element) {
    var key = (string)element["key"];
    if ((bool)element["secret"]) { if (key != field) Tell("type", element); field = key; return; }
    field = key;
    string before;
    var value = (string)element["value"];
    // One never seen before may have been typed in already. A step too many can be taken out, and what is lost cannot be put back.
    if (values.TryGetValue(key, out before) ? before != value : value != "") Tell("type", element);
    values[key] = value;
  }
  void Tell(string action, Dictionary<string, object> element) { tell(new Dictionary<string, object> { { "do", action }, { "on", element } }); }

  public void End() {
    ended = true;
    if (thread != 0) Native.PostThreadMessage(thread, 0x12, IntPtr.Zero, IntPtr.Zero);
    looking.Join(5000);
  }
}
