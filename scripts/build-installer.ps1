$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
  $pkg = Get-Content -Path (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
  $version = $pkg.version
  if (-not $version) {
    throw 'Could not read version from package.json'
  }

  $isccCandidates = @(
    (Get-Command iscc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
    'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
    'C:\Program Files\Inno Setup 6\ISCC.exe',
    (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
  ) | Where-Object { $_ -and (Test-Path $_) }

  $isccPath = $isccCandidates | Select-Object -First 1
  if (-not $isccPath) {
    throw 'Inno Setup 6 compiler (ISCC.exe) not found. Install Inno Setup 6 and retry.'
  }

  $packagedExe = Join-Path $repoRoot 'out\Zentra-win32-x64\Zentra.exe'
  if (-not (Test-Path $packagedExe)) {
    Write-Output 'Packaged app not found; running npm run package...'
    npm run package
    if ($LASTEXITCODE -ne 0) {
      throw "npm run package failed with exit code $LASTEXITCODE"
    }
  }

  $issPath = Join-Path $repoRoot 'installer\zentra.iss'
  Write-Output "Compiling Inno Setup installer for Zentra v$version using $isccPath ..."
  & $isccPath "/DMyAppVersion=$version" $issPath
  if ($LASTEXITCODE -ne 0) {
    throw "ISCC.exe failed with exit code $LASTEXITCODE"
  }

  $outExe = Join-Path $repoRoot "out\make\inno\Zentra-$version-Setup.exe"
  if (-not (Test-Path $outExe)) {
    throw "Expected installer output not found: $outExe"
  }

  $info = Get-Item $outExe
  $mb = [math]::Round($info.Length / 1MB, 2)
  $hash = (Get-FileHash $outExe -Algorithm SHA256).Hash.ToLowerInvariant()
  Write-Output "INSTALLER_OK: $outExe | $($info.Length) B | $mb MB | sha256:$hash"
} finally {
  Pop-Location
}
