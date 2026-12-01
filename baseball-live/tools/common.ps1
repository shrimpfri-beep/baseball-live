# ⚾ 야구 라이브 중계 — 자동화 공통 함수 (Windows PowerShell 5.1 이상)
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root    = Split-Path -Parent $PSScriptRoot
$Site    = Join-Path $Root 'site'
$Helper  = Join-Path $Root '송출도우미'
$CfgPath = Join-Path $Root '설정.json'
$ChromeProfile = Join-Path $env:LOCALAPPDATA 'BaseballLive\ChromeProfile'

function Say($m, $c = 'White') { Write-Host $m -ForegroundColor $c }
function Ok($m)   { Say "  [OK] $m" Green }
function Warn($m) { Say "  [주의] $m" Yellow }
function Bad($m)  { Say "  [실패] $m" Red }
function Step($n, $m) { Say "`n[$n] $m" Cyan }
function Title($m) {
  Say ''
  Say '==================================================' DarkCyan
  Say "  $m" White
  Say '==================================================' DarkCyan
}

function Load-Cfg {
  if (Test-Path $CfgPath) {
    try { return (Get-Content $CfgPath -Raw -Encoding UTF8 | ConvertFrom-Json) } catch {}
  }
  return [pscustomobject]@{ siteUrl = '' }
}
function Save-Cfg($c) { $c | ConvertTo-Json | Set-Content -Path $CfgPath -Encoding UTF8 }

function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Get-NodeVersion {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) { return $null }
  $v = & node --version 2>$null
  return $v
}

function Find-Chrome {
  $list = @(
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
  )
  foreach ($p in $list) { if ($p -and (Test-Path $p)) { return $p } }
  return $null
}

function Test-Port($port) {
  $c = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $c.BeginConnect('127.0.0.1', $port, $null, $null)
    $ok = $iar.AsyncWaitHandle.WaitOne(400) -and $c.Connected
    return $ok
  } catch { return $false } finally { $c.Close() }
}

function Normalize-Url($u) {
  if (-not $u) { return '' }
  $u = $u.Trim().TrimEnd('/')
  if ($u -notmatch '^https?://') { $u = 'https://' + $u }
  return $u
}

# 사이트 배포: 성공하면 workers.dev 주소를 돌려줌
function Deploy-Site {
  Push-Location $Site
  try {
    Say '  Cloudflare에 배포 중... (30초~1분)' Gray
    $lines = & npx wrangler deploy 2>&1 | ForEach-Object { $s = "$_"; Write-Host "    $s" -ForegroundColor DarkGray; $s }
    $code = $LASTEXITCODE
    $m = ($lines -join "`n") | Select-String -Pattern 'https://[A-Za-z0-9.\-]+\.workers\.dev' -AllMatches
    if ($code -eq 0 -and $m) { return $m.Matches[0].Value }
    Warn '자동 배포 중 확인이 필요한 단계가 있습니다. 화면 안내를 따라 진행하세요. (처음이면 workers.dev 하위 주소 등록을 물어볼 수 있음)'
    $p = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c npx wrangler deploy' -NoNewWindow -Wait -PassThru
    if ($p.ExitCode -ne 0) { return $null }
    $u = Read-Host '  위에 표시된 https://....workers.dev 주소를 붙여넣고 Enter'
    return (Normalize-Url $u)
  } finally { Pop-Location }
}

function New-Shortcut($name, $target, $iconIndex) {
  try {
    $desk = [Environment]::GetFolderPath('Desktop')
    $ws = New-Object -ComObject WScript.Shell
    $lnk = $ws.CreateShortcut((Join-Path $desk "$name.lnk"))
    $lnk.TargetPath = $target
    $lnk.WorkingDirectory = (Split-Path -Parent $target)
    $lnk.IconLocation = "$env:SystemRoot\System32\shell32.dll,$iconIndex"
    $lnk.Save()
    return $true
  } catch { return $false }
}
