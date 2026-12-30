<#
.SYNOPSIS
  Generates and synchronizes all official Trimmly brand assets across the monorepo
  from the authoritative master images in brand-assets/source/.

.DESCRIPTION
  Master inputs (never modified, stretched, cropped, or redesigned):
    - brand-assets/source/trimly-logo-transparent-master.png  (Image 1: transparent golden T-scissors)
    - brand-assets/source/trimly-logo-dark-master.jpg         (Image 2: golden T-scissors on #381B15)

  Outputs generated in brand-assets/generated/ and release-assets/, then synced to:
    - assets/
    - apps/customer/assets/
    - apps/staff/assets/
    - apps/owner/mobile/assets/
    - apps/admin/mobile/assets/
    - apps/owner/public/
    - apps/admin/public/
    - packages/ui/src/assets/ (for shared TrimlyLogo component)
    - Existing local Android native res/ folders (if present)

  Note: Never applies the 10 KB salon-logo compression limit to Trimmly platform brand assets.
#>

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$TransparentMaster = Join-Path $RepoRoot 'brand-assets\source\trimly-logo-transparent-master.png'
$DarkMaster        = Join-Path $RepoRoot 'brand-assets\source\trimly-logo-dark-master.jpg'
$GeneratedDir      = Join-Path $RepoRoot 'brand-assets\generated'
$ReleaseDir        = Join-Path $RepoRoot 'release-assets'

# Exact background color sampled from trimly-logo-dark-master.jpg edge pixels (#381B15)
$BrandBrown = [System.Drawing.Color]::FromArgb(255, 0x38, 0x1B, 0x15)

if (-not (Test-Path $TransparentMaster)) { throw "Missing transparent master: $TransparentMaster" }
if (-not (Test-Path $DarkMaster))        { throw "Missing dark master: $DarkMaster" }

New-Item -ItemType Directory -Force -Path $GeneratedDir, $ReleaseDir | Out-Null

function Configure-HighQualityGraphics {
  param([System.Drawing.Graphics]$g)
  $g.CompositingMode    = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.InterpolationMode  = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode      = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode    = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
}

function Get-OpaqueBounds {
  param([System.Drawing.Bitmap]$bmp)
  $minX = $bmp.Width
  $minY = $bmp.Height
  $maxX = 0
  $maxY = 0
  for ($y = 0; $y -lt $bmp.Height; $y++) {
    for ($x = 0; $x -lt $bmp.Width; $x++) {
      if ($bmp.GetPixel($x, $y).A -gt 10) {
        if ($x -lt $minX) { $minX = $x }
        if ($y -lt $minY) { $minY = $y }
        if ($x -gt $maxX) { $maxX = $x }
        if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  return [System.Drawing.Rectangle]::FromLTRB($minX, $minY, $maxX + 1, $maxY + 1)
}

function Save-Png {
  param(
    [System.Drawing.Bitmap]$bmp,
    [string]$outPath
  )
  $dir = Split-Path $outPath -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
}

function New-ResizedOpaqueSquare {
  param(
    [System.Drawing.Bitmap]$src,
    [int]$size,
    [System.Drawing.Color]$bgColor,
    [bool]$roundMask = $false
  )
  $fmt = if ($roundMask) { [System.Drawing.Imaging.PixelFormat]::Format32bppArgb } else { [System.Drawing.Imaging.PixelFormat]::Format24bppRgb }
  $out = New-Object System.Drawing.Bitmap($size, $size, $fmt)
  $g = [System.Drawing.Graphics]::FromImage($out)
  try {
    Configure-HighQualityGraphics $g
    if ($roundMask) {
      $g.Clear([System.Drawing.Color]::Transparent)
      $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
      $path = New-Object System.Drawing.Drawing2D.GraphicsPath
      $path.AddEllipse(0, 0, $size, $size)
      $g.SetClip($path)
      $path.Dispose()
    } else {
      $g.Clear($bgColor)
    }
    $wrap = New-Object System.Drawing.Imaging.ImageAttributes
    $wrap.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
    $dest = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
    $g.DrawImage($src, $dest, 0, 0, $src.Width, $src.Height, [System.Drawing.GraphicsUnit]::Pixel, $wrap)
    $wrap.Dispose()
  } finally {
    $g.Dispose()
  }
  return $out
}

function New-CenteredTransparentCanvas {
  param(
    [System.Drawing.Bitmap]$src,
    [System.Drawing.Rectangle]$bounds,
    [int]$canvasSize,
    [double]$maxFillFraction
  )
  $out = New-Object System.Drawing.Bitmap($canvasSize, $canvasSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($out)
  try {
    Configure-HighQualityGraphics $g
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver

    $scaleX = ($canvasSize * $maxFillFraction) / $bounds.Width
    $scaleY = ($canvasSize * $maxFillFraction) / $bounds.Height
    $scale  = [Math]::Min($scaleX, $scaleY)

    $drawW = $bounds.Width * $scale
    $drawH = $bounds.Height * $scale
    $drawX = ($canvasSize - $drawW) / 2.0
    $drawY = ($canvasSize - $drawH) / 2.0

    $dest = New-Object System.Drawing.RectangleF([single]$drawX, [single]$drawY, [single]$drawW, [single]$drawH)
    $g.DrawImage($src, $dest, [System.Drawing.RectangleF]$bounds, [System.Drawing.GraphicsUnit]::Pixel)
  } finally {
    $g.Dispose()
  }
  return $out
}

function New-WhiteMonochromeFromAlpha {
  param(
    [System.Drawing.Bitmap]$src,
    [System.Drawing.Rectangle]$bounds,
    [int]$canvasSize,
    [double]$maxFillFraction
  )
  $alphaScaled = New-CenteredTransparentCanvas -src $src -bounds $bounds -canvasSize $canvasSize -maxFillFraction $maxFillFraction
  $out = New-Object System.Drawing.Bitmap($canvasSize, $canvasSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  try {
    for ($y = 0; $y -lt $canvasSize; $y++) {
      for ($x = 0; $x -lt $canvasSize; $x++) {
        $a = $alphaScaled.GetPixel($x, $y).A
        if ($a -gt 0) {
          $out.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($a, 255, 255, 255))
        } else {
          $out.SetPixel($x, $y, [System.Drawing.Color]::Transparent)
        }
      }
    }
  } finally {
    $alphaScaled.Dispose()
  }
  return $out
}

Write-Host 'Loading master Trimmly brand logos...' -ForegroundColor Cyan
$transBmp = New-Object System.Drawing.Bitmap($TransparentMaster)
$darkBmp  = New-Object System.Drawing.Bitmap($DarkMaster)

try {
  $bounds = Get-OpaqueBounds -bmp $transBmp
  Write-Host ("Transparent master: {0}x{1}, opaque bbox: x={2}..{3} (w={4}), y={5}..{6} (h={7})" -f `
    $transBmp.Width, $transBmp.Height, $bounds.Left, $bounds.Right, $bounds.Width, $bounds.Top, $bounds.Bottom, $bounds.Height)
  Write-Host ("Dark master: {0}x{1}, target bg: #381B15" -f $darkBmp.Width, $darkBmp.Height)

  # 1. Core official Trimmly brand assets
  $icon1024 = New-ResizedOpaqueSquare -src $darkBmp -size 1024 -bgColor $BrandBrown
  Save-Png $icon1024 (Join-Path $GeneratedDir 'trimly-icon.png')
  Save-Png $icon1024 (Join-Path $GeneratedDir 'trimly-logo.png')
  $icon1024.Dispose()

  $playStore512 = New-ResizedOpaqueSquare -src $darkBmp -size 512 -bgColor $BrandBrown
  Save-Png $playStore512 (Join-Path $GeneratedDir 'trimly-playstore-icon.png')
  Save-Png $playStore512 (Join-Path $ReleaseDir 'trimly-playstore-icon.png')
  $playStore512.Dispose()

  $favicon48 = New-ResizedOpaqueSquare -src $darkBmp -size 48 -bgColor $BrandBrown
  Save-Png $favicon48 (Join-Path $GeneratedDir 'trimly-favicon.png')
  $favicon48.Dispose()

  # High-res transparent logo (balanced 88% fill, zero clipping, exact aspect ratio)
  $logoTrans1024 = New-CenteredTransparentCanvas -src $transBmp -bounds $bounds -canvasSize 1024 -maxFillFraction 0.88
  Save-Png $logoTrans1024 (Join-Path $GeneratedDir 'trimly-logo-transparent.png')
  $logoTrans1024.Dispose()

  # Android adaptive icon foreground: 44.4% height keeps 100% of pixels inside the strictest 66dp safe circle
  $adaptive1024 = New-CenteredTransparentCanvas -src $transBmp -bounds $bounds -canvasSize 1024 -maxFillFraction 0.444
  Save-Png $adaptive1024 (Join-Path $GeneratedDir 'trimly-adaptive-icon.png')
  $adaptive1024.Dispose()

  # Splash screen transparent logo (51% fill fits Android 12+ splash circle cleanly and scales elegantly in RN)
  $splash1024 = New-CenteredTransparentCanvas -src $transBmp -bounds $bounds -canvasSize 1024 -maxFillFraction 0.51
  Save-Png $splash1024 (Join-Path $GeneratedDir 'trimly-splash.png')
  $splash1024.Dispose()

  # Notification icon: 96x96 white monochrome silhouette on transparent background
  $notif96 = New-WhiteMonochromeFromAlpha -src $transBmp -bounds $bounds -canvasSize 96 -maxFillFraction 0.84
  Save-Png $notif96 (Join-Path $GeneratedDir 'trimly-notification-icon.png')
  $notif96.Dispose()

  # Web/PWA crisp 192 & 512 icons
  $pwa192 = New-ResizedOpaqueSquare -src $darkBmp -size 192 -bgColor $BrandBrown
  Save-Png $pwa192 (Join-Path $GeneratedDir 'trimly-pwa-192.png')
  $pwa192.Dispose()

  # 2. Sync to root + all mobile app asset directories (including legacy alias filenames)
  $mobileTargets = @(
    'assets',
    'apps\customer\assets',
    'apps\staff\assets',
    'apps\owner\mobile\assets',
    'apps\admin\mobile\assets'
  )

  $fileMappings = @{
    'trimly-icon.png'              = 'trimly-icon.png'
    'trimly-logo.png'              = 'trimly-logo.png'
    'trimly-logo-transparent.png'  = 'trimly-logo-transparent.png'
    'trimly-adaptive-icon.png'     = 'trimly-adaptive-icon.png'
    'trimly-splash.png'            = 'trimly-splash.png'
    'trimly-favicon.png'           = 'trimly-favicon.png'
    'trimly-notification-icon.png' = 'trimly-notification-icon.png'
    'icon.png'                     = 'trimly-icon.png'
    'adaptive-icon.png'            = 'trimly-adaptive-icon.png'
    'splash.png'                   = 'trimly-splash.png'
    'favicon.png'                  = 'trimly-favicon.png'
  }

  foreach ($relDir in $mobileTargets) {
    $destDir = Join-Path $RepoRoot $relDir
    if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Force -Path $destDir | Out-Null }
    foreach ($entry in $fileMappings.GetEnumerator()) {
      Copy-Item -Force (Join-Path $GeneratedDir $entry.Value) (Join-Path $destDir $entry.Key)
    }
    Write-Host "Synced mobile assets -> $relDir" -ForegroundColor Green
  }

  # 3. Sync to shared UI package assets (used by reusable TrimlyLogo component)
  $uiAssetDir = Join-Path $RepoRoot 'packages\ui\src\assets'
  if (-not (Test-Path $uiAssetDir)) { New-Item -ItemType Directory -Force -Path $uiAssetDir | Out-Null }
  Copy-Item -Force (Join-Path $GeneratedDir 'trimly-logo-transparent.png') (Join-Path $uiAssetDir 'trimly-logo-transparent.png')
  Copy-Item -Force (Join-Path $GeneratedDir 'trimly-icon.png') (Join-Path $uiAssetDir 'trimly-icon.png')
  Copy-Item -Force (Join-Path $GeneratedDir 'trimly-notification-icon.png') (Join-Path $uiAssetDir 'trimly-notification-icon.png')
  Write-Host 'Synced shared UI assets -> packages\ui\src\assets' -ForegroundColor Green

  # 4. Sync to web public directories (Owner Web & Admin Web)
  $webTargets = @(
    'apps\owner\public',
    'apps\admin\public'
  )
  foreach ($relDir in $webTargets) {
    $destDir = Join-Path $RepoRoot $relDir
    if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Force -Path $destDir | Out-Null }
    Copy-Item -Force (Join-Path $GeneratedDir 'trimly-favicon.png') (Join-Path $destDir 'trimly-favicon.png')
    Copy-Item -Force (Join-Path $GeneratedDir 'trimly-logo-transparent.png') (Join-Path $destDir 'trimly-logo-transparent.png')
    Copy-Item -Force (Join-Path $GeneratedDir 'trimly-icon.png') (Join-Path $destDir 'trimly-icon.png')
    Copy-Item -Force (Join-Path $GeneratedDir 'trimly-pwa-192.png') (Join-Path $destDir 'trimly-pwa-192.png')
    Copy-Item -Force (Join-Path $GeneratedDir 'trimly-playstore-icon.png') (Join-Path $destDir 'trimly-pwa-512.png')
    Write-Host "Synced web public assets -> $relDir" -ForegroundColor Green
  }

  # 5. Update existing local gitignored Android native res/ folders if present
  $androidApps = @(
    'apps\customer\android\app\src\main\res',
    'apps\staff\android\app\src\main\res',
    'apps\owner\mobile\android\app\src\main\res',
    'apps\admin\mobile\android\app\src\main\res'
  )

  $launcherDensities = @{
    'mdpi'    = @{ icon = 48;  fg = 108; splash = 288 }
    'hdpi'    = @{ icon = 72;  fg = 162; splash = 432 }
    'xhdpi'   = @{ icon = 96;  fg = 216; splash = 576 }
    'xxhdpi'  = @{ icon = 144; fg = 324; splash = 864 }
    'xxxhdpi' = @{ icon = 192; fg = 432; splash = 1152 }
  }

  foreach ($resRel in $androidApps) {
    $resRoot = Join-Path $RepoRoot $resRel
    if (-not (Test-Path $resRoot)) { continue }

    # Update colors.xml to match #381B15 (eliminates white flash & off-color adaptive bg)
    $colorsPath = Join-Path $resRoot 'values\colors.xml'
    if (Test-Path $colorsPath) {
      $xmlText = Get-Content -Raw -Path $colorsPath
      $xmlText = [regex]::Replace($xmlText, '(<color name="splashscreen_background">)[^<]+(</color>)', '${1}#381B15${2}')
      $xmlText = [regex]::Replace($xmlText, '(<color name="iconBackground">)[^<]+(</color>)', '${1}#381B15${2}')
      Set-Content -Path $colorsPath -Value $xmlText -NoNewline -Encoding UTF8
    }

    foreach ($d in $launcherDensities.GetEnumerator()) {
      $density = $d.Key
      $sizes   = $d.Value

      $mipmapDir = Join-Path $resRoot "mipmap-$density"
      if (Test-Path $mipmapDir) {
        # Remove stale .webp files of the same resource name so aapt2 never hits duplicate resources
        foreach ($stale in @('ic_launcher.webp', 'ic_launcher_round.webp', 'ic_launcher_foreground.webp')) {
          $sp = Join-Path $mipmapDir $stale
          if (Test-Path $sp) { Remove-Item -Force $sp }
        }
        $sq = New-ResizedOpaqueSquare -src $darkBmp -size $sizes.icon -bgColor $BrandBrown
        Save-Png $sq (Join-Path $mipmapDir 'ic_launcher.png')
        $sq.Dispose()

        $rd = New-ResizedOpaqueSquare -src $darkBmp -size $sizes.icon -bgColor $BrandBrown -roundMask $true
        Save-Png $rd (Join-Path $mipmapDir 'ic_launcher_round.png')
        $rd.Dispose()

        $fg = New-CenteredTransparentCanvas -src $transBmp -bounds $bounds -canvasSize $sizes.fg -maxFillFraction 0.444
        Save-Png $fg (Join-Path $mipmapDir 'ic_launcher_foreground.png')
        $fg.Dispose()
      }

      $drawableDir = Join-Path $resRoot "drawable-$density"
      if (Test-Path $drawableDir) {
        $spl = New-CenteredTransparentCanvas -src $transBmp -bounds $bounds -canvasSize $sizes.splash -maxFillFraction 0.51
        Save-Png $spl (Join-Path $drawableDir 'splashscreen_logo.png')
        $spl.Dispose()
      }
    }

    Write-Host "Updated local Android native resources -> $resRel" -ForegroundColor Green
  }

  Write-Host "`nDone! All Trimmly brand assets generated and synchronized." -ForegroundColor Cyan
} finally {
  $transBmp.Dispose()
  $darkBmp.Dispose()
}
