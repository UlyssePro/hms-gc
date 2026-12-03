param()
$ErrorActionPreference = "SilentlyContinue"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# 1. Liberer les ports 3000 et 3001 (Next.js et Socket.io)
$ports = @(3000, 3001)
foreach ($port in $ports) {
  $owners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($o in $owners) {
    if ($o) { Stop-Process -Id $o -Force -ErrorAction SilentlyContinue }
  }
}
Start-Sleep -Seconds 1

# 1bis. Verifier la presence d'un build de production (.next) ; sinon le generer
$nextDir = Join-Path $root ".next"
$buildId = Join-Path $nextDir "BUILD_ID"
if (-not (Test-Path $buildId)) {
  Write-Host "Aucun build de production détecté, lancement de 'npm run build'..."
  $buildProc = Start-Process -FilePath "powershell.exe" -ArgumentList "-NoProfile -ExecutionPolicy Bypass -Command `"npm run build`"" -WorkingDirectory $root -Wait -PassThru
  if ($buildProc.ExitCode -ne 0) {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show("Le build de production a échoué.", "Erreur HMS-GC", 0, 16)
    exit 1
  }
}

# 2. Lancer npm start en arriere-plan
$proc = Start-Process -FilePath "npm.cmd" -ArgumentList "run","start" -WorkingDirectory $root -WindowStyle Hidden -PassThru

# 3. Attendre que le port 3000 soit pret et reponde (timeout 60s)
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) {
    try {
      $response = Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 2 -ErrorAction SilentlyContinue
      if ($response -and $response.StatusCode -eq 200) {
        $ready = $true
        break
      }
    } catch {}
  }
}

if (-not $ready) {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show("Le serveur HMS-GC n'a pas pu démarrer dans le délai prévu.", "Erreur HMS-GC", 0, 16)
  exit 1
}

# 4. Detecter Chrome et ouvrir l'application
$chromePaths = @(
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
  "C:\Program Files\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chrome = $null
foreach ($path in $chromePaths) {
  if (Test-Path $path) {
    $chrome = $path
    break
  }
}

$browserName = "chrome"
if ($chrome) {
  Start-Process $chrome -ArgumentList "--app=http://localhost:3000"
} else {
  Start-Process "msedge" -ArgumentList "--app=http://localhost:3000"
  $browserName = "msedge"
}

# 5. Attendre la fenetre du navigateur pour surveiller son cycle de vie
$appPid = $null
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Milliseconds 500
  $p = Get-CimInstance Win32_Process -Filter "name='$browserName.exe'" -ErrorAction SilentlyContinue |
       Where-Object { $_.CommandLine -match 'localhost:3000' } |
       Select-Object -First 1
  if ($p) {
    $appPid = $p.ProcessId
    break
  }
}

# 6. Quand l'utilisateur ferme la fenetre Chrome, arreter le serveur et liberer les ports
if ($appPid) {
  while (Get-Process -Id $appPid -ErrorAction SilentlyContinue) {
    Start-Sleep -Seconds 2
  }
  Start-Sleep -Seconds 1
  foreach ($port in $ports) {
    $owners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($o in $owners) {
      if ($o) { Stop-Process -Id $o -Force -ErrorAction SilentlyContinue }
    }
  }
  if ($proc -and (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) {
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  }
}
