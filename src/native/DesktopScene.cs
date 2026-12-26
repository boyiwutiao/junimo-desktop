// A read-only sensor for the desktop pet. No hooks, screenshots, audio or storage.
// Stdout contains a mode bitmask and three frames (foreground, cottage, Codex).
// Each frame is a transient target number and four physical pixel coordinates.
// A separate taskbar-covered line reports a change to the seated pet's z-order.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class DesktopScene {
  [StructLayout(LayoutKind.Sequential)]
  struct Rect { public int left,top,right,bottom; }
  [StructLayout(LayoutKind.Sequential)]
  struct Point { public int x,y; }
  [StructLayout(LayoutKind.Sequential)]
  struct MonitorInfo { public int size; public Rect bounds,work; public uint flags; }
  delegate bool Visitor(IntPtr hwnd,IntPtr data);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
  [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr hwnd,int index);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rect bounds);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Rect bounds);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd,ref Point origin);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint command);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd,uint flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfoW(IntPtr screen,ref MonitorInfo info);
  [DllImport("user32.dll")] static extern bool EnumWindows(Visitor callback, IntPtr data);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder name,int length);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int length);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int attribute,out Rect r,int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int attribute,out int value,int size);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr handle,uint flags,StringBuilder name,ref int capacity);

  const int Fullscreen = 1, Meeting = 2, Presentation = 4;
  const int Tool = 0x80, NoActivate = 0x08000000, AppWindow = 0x40000;
  const string None = "0 0 0 0 0";
  static readonly ManualResetEvent Done = new ManualResetEvent(false);
  static IntPtr previous;
  static uint previousOwner, parent;
  static int id;
  // Cache only a transient ID and the result of the Codex path check. This
  // avoids reopening every Chromium process each time a window moves.
  sealed class Target {
    internal uint owner;
    internal int number;
    internal bool? codex;
  }
  static readonly Dictionary<IntPtr,Target> targets = new Dictionary<IntPtr,Target>();

  static uint Owner(IntPtr hwnd) {
    uint pid;
    return hwnd!=IntPtr.Zero && GetWindowThreadProcessId(hwnd,out pid)!=0 ? pid : 0;
  }
  static string ClassName(IntPtr hwnd) {
    var name = new StringBuilder(160);
    return GetClassName(hwnd,name,name.Capacity)>0 ? name.ToString() : "";
  }
  static bool Cloaked(IntPtr hwnd) {
    int value;
    return DwmGetWindowAttribute(hwnd,14,out value,4)==0 && value!=0;
  }
  static Target Identify(IntPtr hwnd,uint owner) {
    Target target;
    if (!targets.TryGetValue(hwnd,out target) || target.owner!=owner) {
      target = new Target {owner=owner};
      targets[hwnd]=target;
    }
    return target;
  }
  static void RetireClosed() {
    var retired = new List<IntPtr>();
    foreach (var entry in targets)
      if (Owner(entry.Key)!=entry.Value.owner) retired.Add(entry.Key);
    foreach (var hwnd in retired) targets.Remove(hwnd);
  }
  static bool Cottage(IntPtr hwnd,uint owner) {
    if (owner!=parent || (GetWindowLongW(hwnd,-16)&0x00c00000)!=0x00c00000) return false;
    // The only title checked for climbing belongs to our own framed window.
    var title = new StringBuilder(32);
    GetWindowText(hwnd,title,title.Capacity);
    return title.ToString()=="祝尼魔小屋";
  }
  static bool Transient(string kind) {
    switch (kind) {
      case "#32768": case "Shell_TrayWnd": case "Shell_SecondaryTrayWnd":
      case "NotifyIconOverflowWindow": case "TopLevelWindowForOverflowXamlIsland":
      case "Windows.UI.Core.CoreWindow": return true;
      default: return false;
    }
  }
  static bool Ordinary(IntPtr hwnd,uint owner) {
    if (hwnd==IntPtr.Zero || !IsWindowVisible(hwnd) || IsIconic(hwnd) || Cloaked(hwnd) ||
        (GetWindowLongW(hwnd,-20) & (Tool|NoActivate))!=0) return false;
    if (owner==parent) return Cottage(hwnd,owner);
    string kind=ClassName(hwnd);
    return owner!=0 && kind!="" && kind!="Progman" && kind!="WorkerW" && !Transient(kind);
  }
  // A maximized window still has a title bar or taskbar. Check the client area
  // against the entire screen, including displays with negative coordinates.
  static bool CoversScreen(IntPtr hwnd,Rect screen) {
    Rect area;
    var origin = new Point();
    if (!GetClientRect(hwnd,out area) || !ClientToScreen(hwnd,ref origin)) return false;
    return origin.x<=screen.left+1 && origin.y<=screen.top+1 &&
      origin.x+area.right>=screen.right-1 && origin.y+area.bottom>=screen.bottom-1;
  }
  static string Geometry(IntPtr hwnd,uint owner,bool windows,out bool full) {
    full=false;
    if (!Ordinary(hwnd,owner)) return None;
    var screen = MonitorFromWindow(hwnd,0);
    var info = new MonitorInfo { size=Marshal.SizeOf(typeof(MonitorInfo)) };
    if (screen==IntPtr.Zero || !GetMonitorInfoW(screen,ref info)) return None;
    full=CoversScreen(hwnd,info.bounds);
    if (!windows || full || IsZoomed(hwnd)) return None;
    // Keep the unscaled DWM top edge. The Electron side checks clearance
    // against the pet's rendered body, not a fixed physical pixel threshold.
    Rect r;
    if (DwmGetWindowAttribute(hwnd,9,out r,16)!=0 || r.left>=r.right || r.top>=r.bottom ||
        r.right<=info.work.left || r.left>=info.work.right || r.bottom<=info.work.top ||
        r.top>=info.work.bottom || Owner(hwnd)!=owner) return None;
    Target target=Identify(hwnd,owner);
    if (target.number==0) {
      id=id==Int32.MaxValue ? 1 : id+1;
      target.number=id;
    }
    return String.Format(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4}",
      target.number,r.left,r.top,r.right-r.left,r.bottom-r.top);
  }

  static string ImagePath(uint pid) {
    var proc = OpenProcess(0x1000,false,pid); // PROCESS_QUERY_LIMITED_INFORMATION
    if (proc==IntPtr.Zero) return "";
    try {
      int len=1024;
      var name=new StringBuilder(len);
      return QueryFullProcessImageName(proc,0,name,ref len) ? name.ToString() : "";
    } finally { CloseHandle(proc); }
  }
  static bool Codex(IntPtr hwnd,uint owner) {
    if (owner==0 || owner==parent || ClassName(hwnd)!="Chrome_WidgetWin_1") return false;
    // Exclude transient owned popups. WS_EX_APPWINDOW also covers the main
    // packaged window if an invisible owner is supplied by the runtime.
    if (GetWindow(hwnd,4)!=IntPtr.Zero && (GetWindowLongW(hwnd,-20)&AppWindow)==0) return false;
    Target target=Identify(hwnd,owner);
    if (!target.codex.HasValue) {
      string path=ImagePath(owner);
      target.codex=path.IndexOf(@"\OpenAI.Codex_",StringComparison.OrdinalIgnoreCase)>=0 &&
        (path.EndsWith(@"\app\ChatGPT.exe",StringComparison.OrdinalIgnoreCase) ||
         path.EndsWith(@"\app\Codex.exe",StringComparison.OrdinalIgnoreCase));
    }
    return target.codex.Value;
  }

  static string Snapshot(bool windows,ref int mode) {
    IntPtr front=GetForegroundWindow();
    uint owner=Owner(front);
    // A menu can briefly own focus or leave it empty. Re-read the last
    // ordinary window, including its current bounds, across these transitions.
    bool overlay=owner==0 || (owner==parent && !Cottage(front,owner)) || Transient(ClassName(front));
    if (overlay) {
      front=previous;
      owner=Owner(front);
      if (owner!=previousOwner) front=IntPtr.Zero;
    }
    bool full;
    string active=Geometry(front,owner,windows,out full);
    if (full) mode|=Fullscreen;
    string cottage=None,codex=None;
    if (windows) {
      bool fallback=overlay && active==None && !full;
      EnumWindows(delegate(IntPtr hwnd,IntPtr data) {
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
        uint pid=Owner(hwnd);
        bool own=pid==parent;
        bool panel=own && cottage==None && Cottage(hwnd,pid);
        bool client=!own && codex==None && Codex(hwnd,pid);
        if (!panel && !client && !fallback) return true;
        bool ignored;
        // Reuse the foreground frame instead of querying DWM twice, even
        // while the user is dragging the target between monitors.
        string frame=hwnd==front ? active : Geometry(hwnd,pid,true,out ignored);
        if (frame==None) return true;
        if (panel) cottage=frame;
        if (client) codex=frame;
        // Handles an immediate right-click before the first ordinary sample.
        // A background full-screen window must never trigger quiet mode.
        if (fallback) {
          front=hwnd;
          owner=pid;
          active=frame;
          fallback=false;
        }
        return cottage==None || codex==None;
      },IntPtr.Zero);
    }
    previous=front;
    previousOwner=owner;
    return active+" "+cottage+" "+codex;
  }

  // Never send a title, executable name, process id or handle to the app.
  static string Client(uint pid) {
    string exe=Path.GetFileNameWithoutExtension(ImagePath(pid)).ToLowerInvariant();
    switch(exe) {
      case "zoom": case "wemeetapp": case "tencentmeeting": case "ms-teams":
      case "ms-teams_modulehost": case "teams": case "feishu": case "lark":
      case "dingtalk": case "webex": return exe;
      default: return "";
    }
  }
  static bool InCall(string client,string kind,string caption) {
    if (client.Length==0) return false;
    if (client=="zoom" && (kind=="ZPContentViewWndClass" || kind=="ZPFloatVideoWndClass")) return true;
    if (client=="wemeetapp" || client=="tencentmeeting") {
      if (kind.IndexOf("MeetingWnd",StringComparison.OrdinalIgnoreCase)>=0 ||
          caption.StartsWith("腾讯会议号") || caption.StartsWith("会议号：")) return true;
    }
    string title=caption.Trim().ToLowerInvariant();
    return title=="zoom meeting" || title=="zoom 会议" || title=="meeting | microsoft teams" ||
      title=="会议 | microsoft teams" || title.Contains("(meeting) | microsoft teams") ||
      title.Contains("call in progress") || title.Contains("in a meeting") ||
      title.Contains("会议中") || title.Contains("会议进行中") || title.Contains("通话中") ||
      title.Contains("正在共享屏幕") || title.Contains("正在共享桌面");
  }
  static bool MeetingActive() {
    // Keep the per-process lookup only for this pass over visible windows.
    var clients = new Dictionary<uint,string>();
    bool found=false;
    EnumWindows(delegate(IntPtr hwnd,IntPtr data) {
      if (!IsWindowVisible(hwnd)) return true;
      uint pid=Owner(hwnd);
      if (pid==0 || pid==parent) return true;
      string client;
      if (!clients.TryGetValue(pid,out client)) clients[pid]=client=Client(pid);
      if (client.Length==0 || Cloaked(hwnd)) return true;
      var caption = new StringBuilder(256);
      GetWindowText(hwnd,caption,caption.Capacity);
      found=InCall(client,ClassName(hwnd),caption.ToString());
      return !found;
    },IntPtr.Zero);
    return found;
  }

  // Only inspect z-order while the pet actually extends into a bottom bar.
  // Transparent/click-through pets cannot reliably use a pointer hit test.
  static bool OverBar(IntPtr pet,out Rect b,out MonitorInfo m) {
    b=new Rect();
    m=new MonitorInfo {size=Marshal.SizeOf(typeof(MonitorInfo))};
    return pet!=IntPtr.Zero && Owner(pet)==parent && IsWindowVisible(pet) &&
      GetWindowRect(pet,out b) && GetMonitorInfoW(MonitorFromWindow(pet,0),ref m) &&
      m.work.bottom<m.bounds.bottom && b.bottom>m.work.bottom;
  }
  static bool BarAbove(IntPtr pet,Rect b,int edge) {
    bool covered=false;
    EnumWindows(delegate(IntPtr hwnd,IntPtr data) {
      if(hwnd==pet)return false;
      Rect r;
      if(!IsWindowVisible(hwnd) || IsIconic(hwnd) || !GetWindowRect(hwnd,out r) ||
         r.bottom<=edge || r.top>=b.bottom || r.left>=b.right || r.right<=b.left)return true;
      // The taskbar can have separate shell surfaces on secondary monitors.
      // Ignore ordinary windows and menus that straddle the edge.
      if(r.top<edge-1) {
        string kind=ClassName(hwnd);
        if(kind!="Shell_TrayWnd" && kind!="Shell_SecondaryTrayWnd")return true;
      }
      if(Cloaked(hwnd))return true;
      covered=true;
      return false;
    },IntPtr.Zero);
    return covered;
  }
  static int Main(string[] args) {
    if ((args.Length!=3 && args.Length!=4) || !UInt32.TryParse(args[0],out parent) || parent==0) return 1;
    uint handle=0;
    if(args.Length==4 && !UInt32.TryParse(args[3],out handle))return 1;
    IntPtr pet=new IntPtr((long)handle);
    bool windows=args[1]=="1", quiet=args[2]=="1";
    if (!windows && !quiet) return 0;
    SetThreadDpiAwarenessContext(new IntPtr(-4));
    ThreadPool.QueueUserWorkItem(delegate {
      try { Console.ReadLine(); } catch(IOException) {}
      Done.Set();
    });
    string last=null;
    bool meeting=false;
    int frame=0;
    do {
      int mode=0;
      if (frame==0) RetireClosed();
      string target=Snapshot(windows,ref mode);
      if (quiet) {
        int state;
        if (SHQueryUserNotificationState(out state)==0) {
          if (state==3) mode|=Fullscreen;
          if (state==4 || (state==2 && (mode&Fullscreen)==0)) mode|=Presentation;
        }
        if (frame%4==0) meeting=MeetingActive();
        if (meeting) mode|=Meeting;
      } else mode=0;
      string record=mode.ToString(CultureInfo.InvariantCulture)+" "+target;
      if (record!=last || frame==0) {
        try { Console.WriteLine(record); Console.Out.Flush(); }
        catch(IOException) { break; }
        last=record;
      }
      frame=(frame+1)%12;
      // Preserve the 400 ms scene cadence. During a sit, check the shell
      // between samples and send at most one correction per scene interval.
      Rect bounds;
      MonitorInfo monitor;
      if(!OverBar(pet,out bounds,out monitor)) {
        if(Done.WaitOne(400))break;
      } else {
        bool sent=false;
        for(int n=0;n<5;n++){
          if(!sent && BarAbove(pet,bounds,monitor.work.bottom)){
            try { Console.WriteLine("taskbar-covered"); Console.Out.Flush(); }
            catch(IOException) { return 0; }
            sent=true;
          }
          if(Done.WaitOne(80))return 0;
        }
      }
    } while(true);
    return 0;
  }
}
