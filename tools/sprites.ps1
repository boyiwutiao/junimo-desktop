# Rebuild the source's 16 px logical cells, snapped to a common palette.
# Run from PowerShell on Windows. Source files never serve as output paths.
[CmdletBinding()]
param([string]$Source = (Split-Path (Split-Path $PSScriptRoot)), [switch]$All)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$project = Split-Path $PSScriptRoot
$preview = Join-Path $project 'preview'
[void][IO.Directory]::CreateDirectory($preview)

function Get-CellMedian([Drawing.Bitmap]$Image, [int]$X, [int]$Y) {
    # Inner samples avoid the JPEG ringing near the edges of the original tiles.
    $r = [byte[]]::new(36)
    $g = [byte[]]::new(36)
    $b = [byte[]]::new(36)
    $k = 0
    foreach ($dy in 5..10) {
        foreach ($dx in 5..10) {
            $p = $Image.GetPixel(16*$X+$dx, 16*$Y+$dy)
            $r[$k]=$p.R; $g[$k]=$p.G; $b[$k]=$p.B
            $k++
        }
    }
    [Array]::Sort($r); [Array]::Sort($g); [Array]::Sort($b)
    [Drawing.Color]::FromArgb($r[18],$g[18],$b[18])
}

function Get-SpriteGrid([string]$File) {
    $src = [Drawing.Bitmap]::FromFile($File)
    try {
        if ($src.Width -ne 832 -or $src.Height -ne 832) { throw "Unknown source grid in $File" }
        # x=17..32 and y=12..44 enclose the complete speech bubble and character.
        # This excludes the isolated lower right credit. Keep one white cell around
        # the crop for 4-neighbour flood fill, including the diagonal pixel corners.
        $grid = [string[,]]::new(18,35)
        $samples = @{}
        for ($y=0; $y -lt 35; $y++) {
            for ($x=0; $x -lt 18; $x++) {
                $p = Get-CellMedian $src ($x+16) ($y+11)
                $R=$p.R; $G=$p.G; $B=$p.B
                if ($R -gt 239 -and $G -gt 239 -and $B -gt 239) { $key = 'white' }
                elseif ($y -ge 19) {
                    if ($R -ge 150) { $key = 'blush' }
                    elseif ($G -gt 190) { $key = 'cyan' }
                    elseif ($G -gt 120) { $key = 'blue' }
                    elseif ($G -gt 60) { $key = 'shadow' }
                    else { $key = 'navy' }
                }
                elseif ($R -lt 18 -and $G -lt 18 -and $B -lt 18) { $key = 'ink' }
                elseif ([Math]::Abs($R-$G) -lt 9 -and [Math]::Abs($R-$B) -lt 9) {
                    $key = if ($R -lt 135) { 'graphite' } else { 'grey' }
                }
                elseif ($R -gt 230 -and $G -gt 170 -and $B -gt 170) { $key = 'pink' }
                elseif ($B -gt 165 -and $R -lt 70) {
                    $key = if ($G -lt 122) { 'waterDark' } else { 'waterBlue' }
                }
                elseif ($R -lt 110 -and $B -lt 65) { $key = 'bronze' }
                elseif ($R -gt 225 -and $G -gt 192) { $key = 'gold' }
                elseif ($R -gt 225 -and $G -gt 112) { $key = 'orange' }
                elseif ($R -gt 225) { $key = 'red' }
                elseif ($R -gt 152 -and $G -lt 92) { $key = 'crimson' }
                else { throw "Unknown cell ($x,$y), $p" }
                if (-not $samples.ContainsKey($key)) { $samples[$key] = [Collections.Generic.List[Drawing.Color]]::new() }
                $samples[$key].Add($p)
                $grid[$x,$y] = $key
            }
        }
    } finally { $src.Dispose() }
    $queue = [Collections.Generic.Queue[int]]::new()
    $queue.Enqueue(0)
    while ($queue.Count) {
        $index = $queue.Dequeue()
        $x = $index % 18
        $y = [int][Math]::Floor($index/18)
        if ($grid[$x,$y] -ne 'white') { continue }
        $grid[$x,$y] = ''
        if ($x -gt 0) { $queue.Enqueue($index-1) }
        if ($x -lt 17) { $queue.Enqueue($index+1) }
        if ($y -gt 0) { $queue.Enqueue($index-18) }
        if ($y -lt 34) { $queue.Enqueue($index+18) }
    }
    $palette = @{}
    foreach ($key in $samples.Keys) {
        $list = $samples[$key]
        $i = [int][Math]::Floor($list.Count/2)
        $palette[$key] = [Drawing.Color]::FromArgb(($list.R | Sort-Object)[$i],($list.G | Sort-Object)[$i],($list.B | Sort-Object)[$i])
    }
    $palette.white = [Drawing.Color]::White
    [PSCustomObject]@{Cells=$grid; Palette=$palette}
}

function Write-Sprite($Sprite,[string]$File) {
    $out = [Drawing.Bitmap]::new(512,512,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [Drawing.Graphics]::FromImage($out)
    $g.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
    $g.Clear([Drawing.Color]::Transparent)
    $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::None
    $brush = [Drawing.SolidBrush]::new([Drawing.Color]::Black)
    $counts = @{}
    try {
        for ($y=1; $y -le 33; $y++) {
            for ($x=1; $x -le 16; $x++) {
                $key=$Sprite.Cells[$x,$y]
                if (!$key) { continue }
                $counts[$key]++
                $brush.Color=$Sprite.Palette[$key]
                # Integer nearest-neighbour enlargement of 16x33 logical cells.
                $g.FillRectangle($brush,144+14*($x-1),24+14*($y-1),14,14)
            }
        }
        $out.Save($File, [Drawing.Imaging.ImageFormat]::Png)
    } finally { $brush.Dispose(); $g.Dispose(); $out.Dispose() }
    foreach ($key in ($counts.Keys | Sort-Object)) {
        Write-Host ('{0,-10} #{1} {2,3} cells' -f $key,$Sprite.Palette[$key].ToArgb().ToString('x8').Substring(2),$counts[$key])
    }
    if ($counts.white -lt 55 -or $counts.blush -ne 4 -or $counts.cyan -lt 8) { throw 'Lost bubble fill or face details' }
}

$heart = Get-SpriteGrid (Join-Path $Source '8.png')
Write-Sprite $heart (Join-Path $preview '01_heart.png')
if (!$All) { return }
$outDir = Join-Path $project 'assets/junimo'
[void][IO.Directory]::CreateDirectory($outDir)
$mapping = [ordered]@{
    '01_heart'=8; '02_drop'=6; '03_question'=1; '04_smile'=2; '05_dots'=4
    '06_music'=5; '07_confused'=7; '08_exclaim'=3; '09_sleep'=9
}
foreach ($name in $mapping.Keys) {
    $id = $mapping[$name]
    Write-Host "[$name]   $id.png"
    $sprite = if ($id -eq 8) { $heart } else { Get-SpriteGrid (Join-Path $Source "$id.png") }
    # All nine share the same body and bubble. Verify geometry before reusing colors.
    for ($y=1; $y -le 33; $y++) {
        for ($x=1; $x -le 16; $x++) {
            $k = $sprite.Cells[$x,$y]
            $ref = $heart.Cells[$x,$y]
            if ($y -gt 16 -and $k -ne $ref) {
                throw "Silhouette mismatch $name at $x,$y ($k vs $ref)"
            }
            # The lower-right corner and tail vary by one tile in the originals.
            # Use a fixed frame. Its inner 11x8 area is reserved for the symbols.
            if ($id -ne 8 -and $y -le 16) {
                if ($x -ge 3 -and $x -le 13 -and $y -ge 3 -and $y -le 10) {
                    if (!$k) { throw "Open bubble in $name" }
                } else {
                    if ($k -and $k -notin 'grey','ink','white') { throw "Overlap with border in $name" }
                    $sprite.Cells[$x,$y] = if ($ref -in 'crimson','red','orange','gold') { 'white' } else { $ref }
                }
            }
        }
    }
    foreach ($key in @($heart.Palette.Keys)) { $sprite.Palette[$key] = $heart.Palette[$key] }
    Write-Sprite $sprite (Join-Path $outDir "$name.png")
}
