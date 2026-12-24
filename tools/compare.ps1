param([string]$Source = (Split-Path (Split-Path $PSScriptRoot)))
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$dir=Join-Path (Split-Path $PSScriptRoot) 'preview'
$old=[Drawing.Bitmap]::FromFile((Join-Path $Source '8.png'))
$new=[Drawing.Bitmap]::FromFile((Join-Path $dir '01_heart.png'))
$board=[Drawing.Bitmap]::new(1200,816)
$g=[Drawing.Graphics]::FromImage($board)
$g.Clear([Drawing.ColorTranslator]::FromHtml('#f3f6f9'))
$g.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$g.PixelOffsetMode=[Drawing.Drawing2D.PixelOffsetMode]::Half
function Paint-Block($x,$y,$w,$h,$hex) {
    $b=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml("#$hex"))
    $g.FillRectangle($b,[int]$x,[int]$y,[int]$w,[int]$h)
    $b.Dispose()
}
function Paint-Label($x,$y,$str,$size,$hex,$bold=$false) {
    $b=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml("#$hex"))
    $style=if ($bold) { [Drawing.FontStyle]::Bold } else { [Drawing.FontStyle]::Regular }
    $font=[Drawing.Font]::new('Microsoft YaHei UI',$size,$style,[Drawing.GraphicsUnit]::Pixel)
    $g.DrawString($str,$font,$b,[single]$x,[single]$y)
    $font.Dispose(); $b.Dispose()
}
function Paint-Image($pic,$x,$y,$w,$h,$sx,$sy,$sw,$sh) {
    $g.DrawImage($pic,[Drawing.Rectangle]::new($x,$y,$w,$h),$sx,$sy,$sw,$sh,[Drawing.GraphicsUnit]::Pixel)
}
Paint-Label 34 24 '祝尼魔   /   爱心气泡' 32 '142945' $true
Paint-Label 908 36 '8.png   →   01_heart.png' 20 '50687b'
Paint-Label 36 94 '原图' 22 '263e5a' $true
Paint-Label 114 98 '主体局部' 17 '5b6e83'
Paint-Label 436 94 '清洗后' 22 '263e5a' $true
Paint-Label 536 98 '透明背景' 17 '5b6e83'
Paint-Label 836 94 '桌面预览' 22 '263e5a' $true
Paint-Label 955 98 '半尺寸' 17 '5b6e83'
Paint-Image $old 40 144 376 592 212 160 376 592
Paint-Block 440 144 376 592 'd6e0ea'
for ($i=0; $i -lt 24; $i++) {
    for ($j=0;$j -lt 37;$j++) {
        if (($i+$j)%2 -eq 0) { Paint-Block (440+16*$i) (144+16*$j) ([Math]::Min(16,376-16*$i)) 16 'e8eef4' }
    }
}
Paint-Image $new 500 176 256 528 144 24 224 462
Paint-Block 840 144 320 320 '354962'
Paint-Image $new 872 176 256 256 0 0 512 512
Paint-Label 836 484 '原图右下角' 19 '263e5a' $true
Paint-Block 840 522 320 100 'ffffff'
Paint-Image $old 853 523 294 98 538 734 294 98
Paint-Label 835 638 '水印在主体外，已完整移除。' 18 '38536b'
Paint-Label 835 686 '512 × 512    /    RGBA PNG' 19 '263e5a' $true
Paint-Label 35 758 '左右主体按相同比例展示。棋盘格和深色底只用于检查透明边缘。' 18 '50687b'
$board.Save((Join-Path $dir 'before-after.png'),[Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $board.Dispose(); $new.Dispose(); $old.Dispose()
