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
  }

  void Listen() {
    thread = Native.GetCurrentThreadId();
    var set = Native.SetWindowsHookEx(14, hook, Native.GetModuleHandle(null), 0);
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
    string field = null, value = null;
    var keys = new Dictionary<int, string> { { 0x0D, "Enter" }, { 0x1B, "Escape" }, { 0x26, "ArrowUp" }, { 0x28, "ArrowDown" } };
    foreach (var key in keys.Keys) Native.GetAsyncKeyState(key);
    while (!ended) {
      try {
        var frame = subject.Frame(whole);
        // First what was typed, which came before the click that left the field.
        if (subject.Owns(Native.GetForegroundWindow())) {
          var focused = elements.Focused(frame, subject.Scale);
          if ((int)focused["process"] == subject.Process && (bool)focused["writable"]) {
            var path = (string)focused["path"];
            if (path != field) { field = path; value = (bool)focused["secret"] ? "" : (string)focused["value"]; if ((bool)focused["secret"]) Tell("type", focused); }
            else if (!(bool)focused["secret"] && (string)focused["value"] != value) { value = (string)focused["value"]; Tell("type", focused); }
          } else field = null;
          foreach (var key in keys) if ((Native.GetAsyncKeyState(key.Key) & 1) != 0) tell(new Dictionary<string, object> { { "do", "press" }, { "key", key.Value } });
        }
        while (true) {
          Native.Point at;
          lock (clicks) { if (clicks.Count == 0) break; at = clicks.Dequeue(); }
          var under = elements.Under(at, frame, subject.Scale);
          if ((int)under["process"] == subject.Process && !((bool)under["writable"] && (string)under["kind"] == "edit")) Tell("click", under);
        }
      } catch {
        // What was there is gone already.
      }
      Thread.Sleep(40);
    }
  }
  void Tell(string action, Dictionary<string, object> element) { tell(new Dictionary<string, object> { { "do", action }, { "on", element } }); }

  public void End() {
    // Lets the last thing typed be seen.
    Thread.Sleep(150);
    ended = true;
    if (thread != 0) Native.PostThreadMessage(thread, 0x12, IntPtr.Zero, IntPtr.Zero);
    looking.Join(1500);
  }
}
