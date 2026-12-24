$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$dir=Join-Path (Split-Path $PSScriptRoot) 'assets'
$img=[Drawing.Bitmap]::FromFile((Join-Path $dir 'junimo/01_heart.png'))
$icons=foreach ($w in @(16,32,48,64,128,256)) {
    $s=[int]($w/16)
    $bitmap=[Drawing.Bitmap]::new($w,$w)
    $g=[Drawing.Graphics]::FromImage($bitmap)
    for ($r=0; $r -lt 15; $r++) {
        for ($c=0; $c -lt 14; $c++) {
            $brush=[Drawing.SolidBrush]::new($img.GetPixel((165+14*$c),(283+14*$r)))
            $g.FillRectangle($brush,(1+$c)*$s,($r*$s+[int]($s/2)),$s,$s)
            $brush.Dispose()
        }
    }
    $ms=[IO.MemoryStream]::new()
    $bitmap.Save($ms,[Drawing.Imaging.ImageFormat]::Png)
    if ($w -eq 16) { [IO.File]::WriteAllBytes((Join-Path $dir 'tray.png'),$ms.ToArray()) }
    [PSCustomObject]@{ W=$w; Data=$ms.ToArray() }
    $g.Dispose(); $bitmap.Dispose(); $ms.Dispose()
}
$img.Dispose()
$writer=[IO.BinaryWriter]::new([IO.File]::Create((Join-Path $dir 'junimo.ico')))
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$icons.Length)
$offset=6+16*$icons.Length
foreach ($icon in $icons) {
    $writer.Write([byte]($icon.W%256)); $writer.Write([byte]($icon.W%256))
    $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]32)
    $writer.Write([int]$icon.Data.Length); $writer.Write([int]$offset)
    $offset+=$icon.Data.Length
}
foreach ($icon in $icons) { $writer.Write([byte[]]$icon.Data) }
$writer.Dispose()
