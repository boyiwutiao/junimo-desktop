$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$colors = Get-Content -LiteralPath (Join-Path $root 'assets/palettes.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$output = Join-Path $root 'assets/colors'
$preview = Join-Path $root 'preview'
[void][IO.Directory]::CreateDirectory($output)
[void][IO.Directory]::CreateDirectory($preview)

$source = [Drawing.Bitmap]::FromFile((Join-Path $root 'assets/tray.png'))
$board = [Drawing.Bitmap]::new(1008,728)
$g = [Drawing.Graphics]::FromImage($board)
$g.Clear([Drawing.ColorTranslator]::FromHtml('#f3f6f9'))
$g.PixelOffsetMode = 'Half'
$g.InterpolationMode = 'NearestNeighbor'
$g.TextRenderingHint = 'AntiAliasGridFit'
$center = [Drawing.StringFormat]::new()
$center.Alignment = 'Center'
$ink = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#142945'))
$muted = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#425975'))
$paper = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#e1ebf4'))
$chip = [Drawing.SolidBrush]::new([Drawing.Color]::Black)
$title = [Drawing.Font]::new('Microsoft YaHei UI',29,1,2)
$label = [Drawing.Font]::new('Microsoft YaHei UI',20,1,2)
$note = [Drawing.Font]::new('Microsoft YaHei UI',18,0,2)
try {
    if ($source.Width -ne 16 -or $source.Height -ne 16) { throw 'Expected a 16x16 tray image.' }
    $g.DrawString('祝尼魔   /   十二种配色',$title,$ink,28,17)
    $g.DrawString('五彩碎片 · 自动轮换',$note,$muted,809,27)
    $index = 0
    foreach ($entry in $colors.PSObject.Properties) {
        $name = $entry.Name
        $palette = $entry.Value
        # 仅替换三种蓝色，保持透明像素、轮廓和腮红不变。
        $map = @{}
        foreach ($role in 'body','light','shadow') {
            $from = [Drawing.ColorTranslator]::FromHtml($colors.blue.$role).ToArgb()
            $map[$from] = [Drawing.ColorTranslator]::FromHtml($palette.$role)
        }
        $icon = $source.Clone()
        try {
            $changed = 0
            for ($y=0; $y -lt 16; $y++) {
                for ($x=0; $x -lt 16; $x++) {
                    $pixel = $source.GetPixel($x,$y).ToArgb()
                    if ($map.ContainsKey($pixel)) {
                        $icon.SetPixel($x,$y,$map[$pixel])
                        $changed++
                    }
                }
            }
            if ($changed -ne 84) { throw "Unexpected pixel count for $name ($changed)." }
            $icon.Save((Join-Path $output "$name.png"),[Drawing.Imaging.ImageFormat]::Png)

            $left = 32 + 240 * ($index % 4)
            $top = 76 + 212 * [Math]::Floor($index / 4)
            $g.FillRectangle($paper,[int]$left,[int]$top,224,196)
            $g.DrawImage($icon,[Drawing.Rectangle]::new($left+48,$top+20,128,128),0,0,16,16,[Drawing.GraphicsUnit]::Pixel)
            $g.DrawString($palette.label,$label,$ink,[single]($left+112),[single]($top+151),$center)
            $chip.Color = [Drawing.ColorTranslator]::FromHtml($palette.body)
            $g.FillRectangle($chip,(630+14*$index),34,12,12)
            $index++
        } finally { $icon.Dispose() }
    }
    if ($index -ne 12) { throw 'Expected twelve color palettes.' }
    $board.Save((Join-Path $preview 'colors.png'),[Drawing.Imaging.ImageFormat]::Png)
} finally {
    foreach ($item in $title,$label,$note,$chip,$ink,$muted,$paper,$center,$g,$board,$source) {
        $item.Dispose()
    }
}
