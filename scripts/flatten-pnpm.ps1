# pnpm lays packages out with junctions that only work on the machine that built them. After the standalone web
# folder has been copied with real folders (xcopy), this turns its node_modules into the classic flat layout:
# every package ends up as <root>\node_modules\<name>, where Node finds it from anywhere below. (The first copy of
# a package wins; a Next.js app has no version conflicts that matter here.)
param([Parameter(Mandatory = $true)][string]$Root)
$ErrorActionPreference = "Stop"
$top = Join-Path $Root "node_modules"
$store = Join-Path $top ".pnpm"
if (-not (Test-Path $store)) { return }

function Add-Package($from, $to) {
  if (Test-Path $to) { return }
  New-Item -ItemType Directory -Force $to | Out-Null
  robocopy $from $to /E /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed for $from" }
  $global:LASTEXITCODE = 0
}

# Packages the app itself uses (the copy under web\node_modules) first, then everything in the store.
$sources = @()
$appModules = Join-Path $Root "web\node_modules"
if (Test-Path $appModules) { $sources += $appModules }
Get-ChildItem $store -Directory | ForEach-Object { $inner = Join-Path $_.FullName "node_modules"; if (Test-Path $inner) { $sources += $inner } }

foreach ($src in $sources) {
  Get-ChildItem $src -Directory -Force | Where-Object { $_.Name -ne ".bin" -and $_.Name -ne ".pnpm" } | ForEach-Object {
    if ($_.Name.StartsWith("@")) {
      Get-ChildItem $_.FullName -Directory -Force | ForEach-Object { Add-Package $_.FullName (Join-Path (Join-Path $top $_.Parent.Name) $_.Name) }
    } else {
      Add-Package $_.FullName (Join-Path $top $_.Name)
    }
  }
}
Remove-Item $store -Recurse -Force
if (Test-Path $appModules) { Remove-Item $appModules -Recurse -Force }
