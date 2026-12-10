param(
  [string]$Source = "shots",
  [string]$Destination = "shots/view",
  [int]$MaxWidth = 1280,
  [int]$Quality = 84
)

Add-Type -AssemblyName System.Drawing
if (-not (Test-Path -LiteralPath $Destination)) {
  New-Item -ItemType Directory -Path $Destination | Out-Null
}

$files = Get-ChildItem -LiteralPath $Source -Filter "*.png" | Sort-Object Name
foreach ($file in $files) {
  $img = [System.Drawing.Image]::FromFile($file.FullName)
  try {
    $scale = [Math]::Min(1.0, $MaxWidth / $img.Width)
    $width = [int][Math]::Round($img.Width * $scale)
    $height = [int][Math]::Round($img.Height * $scale)
    $bmp = New-Object System.Drawing.Bitmap($width, $height)
    try {
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.DrawImage($img, 0, 0, $width, $height)
      } finally { $g.Dispose() }

      $encoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
      $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
      $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$Quality)
      $out = Join-Path $Destination ($file.BaseName + ".jpg")
      $bmp.Save($out, $encoder, $params)
      $params.Dispose()
    } finally { $bmp.Dispose() }
  } finally { $img.Dispose() }
}
Write-Output "previews: $($files.Count) -> $Destination"
