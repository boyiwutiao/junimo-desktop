// This helper only subscribes to UIA text change notifications on the Codex
// composer. No keyboard hook, ValuePattern, text ranges, clipboard or UI names.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;

internal static class CodexInput {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
  static readonly ManualResetEvent Done = new ManualResetEvent(false);
  static readonly AutomationEventHandler OnEdit = new AutomationEventHandler(Changed);
  static readonly Stopwatch Clock = Stopwatch.StartNew();
  static readonly object Gate = new object();
  static AutomationElement editor;
  static IntPtr target;
  static int targetProcess;
  static long last = -500;
  static string previous = "";

  static void Send(string value) {
    lock (Gate) {
      if (value == previous && value != "input") return;
      if (value != "input") previous = value;
      try { Console.WriteLine(value); Console.Out.Flush(); }
      catch (IOException) { Done.Set(); }
    }
  }

  static bool IsCodex(IntPtr hwnd) {
    if (hwnd == IntPtr.Zero) return false;
    int pid;
    GetWindowThreadProcessId(hwnd, out pid);
    using (Process p = Process.GetProcessById(pid)) {
#if UI_FIXTURE
      // Compiled only in the isolated Electron fixture, never in the installed helper.
      return pid == Int32.Parse(Environment.GetEnvironmentVariable("JUNIMO_FIXTURE_PID"))
        && p.ProcessName.Equals("electron", StringComparison.OrdinalIgnoreCase);
#else
      string name = p.ProcessName;
      if (!name.Equals("ChatGPT", StringComparison.OrdinalIgnoreCase) &&
          !name.Equals("Codex", StringComparison.OrdinalIgnoreCase)) return false;
      string path = p.MainModule.FileName;
      return path.IndexOf(@"\OpenAI.Codex_", StringComparison.OrdinalIgnoreCase) >= 0 &&
        (path.EndsWith(@"\app\ChatGPT.exe",StringComparison.OrdinalIgnoreCase) ||
         path.EndsWith(@"\app\Codex.exe",StringComparison.OrdinalIgnoreCase));
#endif
    }
  }

  static AutomationElement FindEditor(IntPtr window) {
    AutomationElement root = AutomationElement.FromHandle(window);
    var edits = root.FindAll(TreeScope.Descendants,
      new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
    foreach (AutomationElement element in edits) {
      var info = element.Current;
      if (!info.IsPassword && !info.IsOffscreen && info.IsEnabled &&
          Array.IndexOf(info.ClassName.Split(' '), "ProseMirror") >= 0)
        return element;
    }
    return null;
  }

  static void Changed(object sender, AutomationEventArgs args) {
    try {
      var active = editor;
      int foreground;
      GetWindowThreadProcessId(GetForegroundWindow(),out foreground);
      if (active == null || foreground != targetProcess || GetForegroundWindow() != target ||
          !active.Current.HasKeyboardFocus || active.Current.IsPassword) return;
      lock (Gate) {
        if (Clock.ElapsedMilliseconds - last < 130) return;
        last = Clock.ElapsedMilliseconds;
        Send("input");
      }
    } catch (Exception) { /* a tab or its host disappeared */ }
  }

  static void Clear() {
    var old = editor;
    editor = null;
    if (old != null) {
      try { Automation.RemoveAutomationEventHandler(TextPattern.TextChangedEvent,old,OnEdit); }
      catch (Exception) {}
    }
  }

  // The probe reports only the presence of a suitable control, even if unfocused.
  static int Probe() {
    foreach (string app in new string[] {"ChatGPT","Codex"}) {
      foreach (var p in Process.GetProcessesByName(app)) {
        using (p) {
          try {
            var hwnd = p.MainWindowHandle;
            if (!IsCodex(hwnd)) continue;
            for (int i = 0; i < 6; ++i) {
              if (FindEditor(hwnd) != null) { Send("ready"); return 0; }
              Thread.Sleep(300);
            }
          } catch (Exception) {}
        }
      }
    }
    Send("waiting");
    return 1;
  }

  [MTAThread]
  static int Main(string[] args) {
    if (args.Length == 1 && args[0] == "--probe") return Probe();
    // The parent's stdin pipe is the lifetime of this helper.
    var stop = new Thread(delegate() {
      try { while (Console.ReadLine() != null) {} } catch (IOException) {}
      Done.Set();
    });
    stop.IsBackground = true;
    stop.Start();
    IntPtr seen = IntPtr.Zero;
    long refresh = 0;
    Send("waiting");
    while (!Done.WaitOne(180)) {
      try {
        IntPtr front = GetForegroundWindow();
        bool verify = front != seen || Clock.ElapsedMilliseconds >= refresh;
        if (verify) {
          seen = front;
          refresh = Clock.ElapsedMilliseconds + 2000;
          if (IsCodex(front)) {
            if (front != target) {
              Clear();
              target = front;
              GetWindowThreadProcessId(front,out targetProcess);
            }
          } else if (front == target && target != IntPtr.Zero) {
            Clear(); target = IntPtr.Zero; Send("waiting");
          }
        }
        if (front == IntPtr.Zero || front != target) continue;
        if (verify && editor != null && (!editor.Current.IsEnabled || editor.Current.IsOffscreen ||
            !Array.Exists(editor.Current.ClassName.Split(' '), s => s == "ProseMirror"))) Clear();
        if (editor == null) {
          var next = FindEditor(target);
          if (next == null) {
            Send("waiting");
            Done.WaitOne(700);
            continue;
          }
          Automation.AddAutomationEventHandler(TextPattern.TextChangedEvent,next,TreeScope.Element,OnEdit);
          editor = next;
          Send("ready");
        }
      } catch (Exception) {
        Clear();
        target = IntPtr.Zero;
        seen = IntPtr.Zero;
        Send("waiting");
        Done.WaitOne(500);
      }
    }
    Clear();
    return 0;
  }
}
