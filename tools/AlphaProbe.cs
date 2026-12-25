// Test only the hidden fixture's window region. No desktop capture or pointer movement.
using System;
using System.Runtime.InteropServices;
class AlphaProbe {
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr mode);
    [DllImport("user32.dll")] static extern int GetWindowRgn(IntPtr hwnd, IntPtr region);
    [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int left, int top, int right, int bottom);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr region);
    [DllImport("gdi32.dll")] static extern bool PtInRegion(IntPtr region, int x, int y);

    static void Main(string[] args) {
        SetThreadDpiAwarenessContext(new IntPtr(-4));
        IntPtr pet = new IntPtr(long.Parse(args[0]));
        int width = int.Parse(args[1]), height = int.Parse(args[2]);
        IntPtr region = CreateRectRgn(0,0,0,0);
        try {
            if (GetWindowRgn(pet, region) <= 1) throw new Exception("Missing window region");
            var input = Console.OpenStandardInput();
            int clipped = 0, excess = 0, solid = 0;
            var row = new byte[width];
            for (int y=0; y<height; y++) {
                for (int i=0; i<width;) {
                    int n = input.Read(row, i, width-i);
                    if (n == 0) throw new Exception("Missing canvas pixels");
                    i += n;
                }
                for (int x=0; x<width; x++) {
                    bool covered = PtInRegion(region,x,y);
                    if (row[x] != 0) {
                        solid++;
                        if (!covered) clipped++;
                    } else if (covered) excess++;
                }
            }
            Console.Write("{0} {1} {2}",solid,clipped,excess);
        } finally { DeleteObject(region); }
    }
}
