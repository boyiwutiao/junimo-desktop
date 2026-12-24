$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$base = Split-Path $PSScriptRoot
$dir = Join-Path $base 'assets/junimo'
$manifest = Get-Content (Join-Path $dir 'manifest.json') -Encoding UTF8 -Raw | ConvertFrom-Json
$board = [Drawing.Bitmap]::new(1008,1044)
$g = [Drawing.Graphics]::FromImage($board)
$g.Clear([Drawing.ColorTranslator]::FromHtml('#f3f6f9'))
$g.PixelOffsetMode='Half'
$g.InterpolationMode='NearestNeighbor'
$g.TextRenderingHint='AntiAliasGridFit'
$center=[Drawing.StringFormat]::new()
$center.Alignment='Center'
$ink=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#142945'))
$paper=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#dfeaf3'))
$dark=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#354962'))
$title=[Drawing.Font]::new('Microsoft YaHei UI',29,1,2)
$font=[Drawing.Font]::new('Microsoft YaHei UI',19,1,2)
$g.DrawString('祝尼魔   /   九种气泡',$title,$ink,28,17)
$i=0
foreach ($item in $manifest.images) {
    $img=[Drawing.Bitmap]::FromFile((Join-Path $dir $item.file))
    $x=32+320*($i%3)
    $y=80+316*[Math]::Floor($i/3)
    $bg=if ($i%2) {$dark} else {$paper}
    $fg=if ($i%2) {[Drawing.Brushes]::White} else {$ink}
    $g.FillRectangle($bg,[int]$x,[int]$y,304,300)
    $g.DrawImage($img,[Drawing.Rectangle]::new($x+24,$y+2,256,256),0,0,512,512,[Drawing.GraphicsUnit]::Pixel)
    $g.DrawString(('0{0}    {1}' -f ($i+1),$item.label),$font,$fg,[single]($x+152),[single]($y+259),$center)
    $i++
    $img.Dispose()
}
$board.Save((Join-Path $base 'preview/gallery.png'),[Drawing.Imaging.ImageFormat]::Png)
foreach ($obj in @($font,$title,$ink,$paper,$dark,$center,$g,$board)) { $obj.Dispose() }
