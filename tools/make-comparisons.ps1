Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$outDir = Join-Path $root 'docs/assets'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Make-Comparison {
  param(
    [string]$Before,
    [string]$After,
    [string]$Out,
    [string]$BeforeLabel,
    [string]$AfterLabel,
    [string]$Footer,
    [int]$TargetHeight
  )

  if (-not (Test-Path $Before)) { throw "missing before: $Before" }
  if (-not (Test-Path $After)) { throw "missing after: $After" }

  $beforeImg = [System.Drawing.Image]::FromFile($Before)
  $afterImg = [System.Drawing.Image]::FromFile($After)
  try {
    $bh = [double]$beforeImg.Height
    $bw = [double]$beforeImg.Width
    $ah = [double]$afterImg.Height
    $aw = [double]$afterImg.Width
    $beforeW = [int]([Math]::Round($TargetHeight * ($bw / $bh)))
    $afterW = [int]([Math]::Round($TargetHeight * ($aw / $ah)))
    $pad = 22
    $header = 52
    $width = $beforeW + $afterW + ($pad * 3)
    $height = $TargetHeight + $header + ($pad * 2)

    $bmp = New-Object System.Drawing.Bitmap($width, $height)
    $bmp.SetResolution(96, 96)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.Clear([System.Drawing.Color]::FromArgb(7, 16, 22))
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

      $headFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 13, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
      $subFont = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
      $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(226, 214, 188))
      $subBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(150, 170, 166))
      try {
        $g.DrawString($BeforeLabel, $headFont, $brush, $pad, 16)
        $g.DrawString($AfterLabel, $headFont, $brush, ($beforeW + $pad * 2), 16)
        $g.DrawString($Footer, $subFont, $subBrush, $pad, 36)

        $y = $header + $pad
        $g.DrawImage($beforeImg, (New-Object System.Drawing.Rectangle($pad, $y, $beforeW, $TargetHeight)))
        $g.DrawImage($afterImg, (New-Object System.Drawing.Rectangle(($beforeW + $pad * 2), $y, $afterW, $TargetHeight)))

        $g.DrawRectangle((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(46, 217, 183, 118), 1)), $pad, $y, $beforeW, $TargetHeight)
        $g.DrawRectangle((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(46, 217, 183, 118), 1)), ($beforeW + $pad * 2), $y, $afterW, $TargetHeight)
      } finally {
        $headFont.Dispose(); $subFont.Dispose(); $brush.Dispose(); $subBrush.Dispose()
      }

      $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
      $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
      $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]90)
      $bmp.Save($Out, $codec, $params)
      $params.Dispose()
    } finally {
      $g.Dispose(); $bmp.Dispose()
    }
  } finally {
    $beforeImg.Dispose(); $afterImg.Dispose()
  }
}

Make-Comparison `
  (Join-Path $root 'shots/baseline-desktop-idle.png') `
  (Join-Path $root 'shots/v29-final-desktop-idle.png') `
  (Join-Path $outDir 'comparison-desktop-idle.jpg') `
  'BEFORE / baseline' 'AFTER / v29' '1920 x 1080 / deterministic frame' 640

Make-Comparison `
  (Join-Path $root 'shots/baseline-desktop-focus.png') `
  (Join-Path $root 'shots/v29-final-desktop-focus.png') `
  (Join-Path $outDir 'comparison-desktop-focus.jpg') `
  'BEFORE / off-center' 'AFTER / composed' '1920 x 1080 / deterministic frame' 640

Make-Comparison `
  (Join-Path $root 'shots/baseline-desktop-egg.png') `
  (Join-Path $root 'shots/v29-final-desktop-egg.png') `
  (Join-Path $outDir 'comparison-desktop-egg.jpg') `
  'BEFORE / halo' 'AFTER / editorial halo' '1920 x 1080 / deterministic frame' 640

Make-Comparison `
  (Join-Path $root 'shots/baseline-mobile-idle.png') `
  (Join-Path $root 'shots/v29-final-mobile-idle.png') `
  (Join-Path $outDir 'comparison-mobile-idle.jpg') `
  'BEFORE / mobile' 'AFTER / mobile' '390 x 844 / deterministic frame' 760

Make-Comparison `
  (Join-Path $root 'shots/v28-desktop-idle.png') `
  (Join-Path $root 'shots/v29-final-desktop-idle.png') `
  (Join-Path $outDir 'comparison-v28-v29-desktop.jpg') `
  'BEFORE / v28' 'AFTER / v29 scene + ribbon' '1920 x 1080 / deterministic frame' 640

Make-Comparison `
  (Join-Path $root 'shots/v28-mobile-idle.png') `
  (Join-Path $root 'shots/v29-final-mobile-idle.png') `
  (Join-Path $outDir 'comparison-v28-v29-mobile.jpg') `
  'BEFORE / v28' 'AFTER / v29 scene + ribbon' '390 x 844 / deterministic frame' 760

Write-Output "comparisons -> $outDir"


