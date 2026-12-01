# 2_경기시작 — 점검 → 방송 전용 크롬(스튜디오+컨트롤) → 절전 방지 → 송출 도우미 실행
. (Join-Path $PSScriptRoot 'common.ps1')
Title '야구 라이브 중계 — 경기 시작'

$cfg = Load-Cfg
if (-not $cfg.siteUrl) {
  $u = Read-Host '  중계 사이트 주소를 입력하세요 (예: https://baseball-live.xxx.workers.dev)'
  $cfg.siteUrl = Normalize-Url $u
  Save-Cfg $cfg
}
$url = Normalize-Url $cfg.siteUrl

# 1. 빠른 점검
Step 1 '준비 상태 확인'
if (-not (Get-NodeVersion)) { Bad 'Node.js 없음 → 1_처음설치.bat을 먼저 실행하세요.'; exit 1 }
if (-not (Test-Path (Join-Path $Helper 'node_modules'))) {
  Warn '송출 도우미 구성요소 설치 중...'
  Push-Location $Helper; & npm install --omit=dev --no-audit --no-fund; Pop-Location
}
Ok '송출 도우미 준비됨'
$procs = (Get-Process -ErrorAction SilentlyContinue | ForEach-Object { $_.ProcessName }) -join ' | '
if ($procs -notmatch 'gopro') { Warn 'GoPro Webcam 앱이 꺼져 있습니다 (고프로를 쓰면 실행하세요)' } else { Ok 'GoPro Webcam 실행 중' }
if ($procs -notmatch 'camo|ivcam') { Warn 'Camo/iVCam이 꺼져 있습니다 (아이폰을 쓰면 실행하세요)' } else { Ok '아이폰 카메라 앱 실행 중' }
if ($procs -match '(^| )(obs64|obs32|Zoom|Teams|ms-teams)( |$)') { Warn 'OBS·줌·팀즈가 실행 중이면 카메라를 못 열 수 있습니다 → 종료 권장' }
$bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
if ($bat -and $bat.BatteryStatus -ne 2) { Warn "배터리로 동작 중 ($($bat.EstimatedChargeRemaining)%) — 전원 어댑터를 연결하세요" }

# 2. 방송 전용 크롬
Step 2 '방송 전용 크롬 실행 (방송 스튜디오 + 기록 컨트롤)'
$chrome = Find-Chrome
if (-not $chrome) {
  Bad '크롬을 찾을 수 없습니다. 크롬 설치 후 다시 실행하세요.'
  Start-Process 'https://www.google.com/chrome/'
} else {
  New-Item -ItemType Directory -Force -Path $ChromeProfile | Out-Null
  # 창이 가려지거나 다른 창을 봐도 방송 화면이 느려지지 않도록 백그라운드 절전 기능을 끈 전용 프로필로 실행
  $flags = @(
    "--user-data-dir=`"$ChromeProfile`"",
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run', '--no-default-browser-check',
    '--new-window',
    "`"$url/#studio`"",
    "`"$url/#control`""
  ) -join ' '
  Start-Process -FilePath $chrome -ArgumentList $flags
  Ok "크롬 실행: $url/#studio , $url/#control"
  Say '    처음 실행이면 카메라·마이크·로컬 네트워크 접근을 [허용]하세요. (다음부터는 묻지 않음)' Gray
}

# 3. 절전 방지 + 송출 도우미
Step 3 '절전 방지 + 송출 도우미 실행'
if (Test-Port 8890) {
  Warn '송출 도우미가 이미 실행 중입니다. 이 창은 닫아도 됩니다.'
  exit 0
}
Add-Type -Namespace BBLive -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);' -ErrorAction SilentlyContinue
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED : 이 창이 켜져 있는 동안 화면 꺼짐·절전 방지
[void][BBLive.Power]::SetThreadExecutionState([uint32]2147483651)
Ok '방송 중 화면 꺼짐·절전 모드 방지 켜짐'
Title '방송 준비 완료 — 이 창은 방송이 끝날 때까지 켜 두세요'
Say '  · 방송 스튜디오: [자동 찾기] → 스트림 키 입력 → [방송 시작]' White
Say '  · 기록 컨트롤: [휴대폰 연결] → 휴대폰으로 QR 촬영' White
Say '  · 종료: 스튜디오에서 방송 종료 → 이 창 닫기' White
Push-Location $Helper
try { & node server.js }
finally {
  Pop-Location
  [void][BBLive.Power]::SetThreadExecutionState([uint32]2147483648)
}
