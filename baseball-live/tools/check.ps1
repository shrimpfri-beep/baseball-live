# 4_장비점검 — 카메라 · 인터넷 업로드 속도 · 전원 · 그래픽카드 · 송출 준비 상태
param([switch]$Quick)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $Quick) { Title '야구 라이브 중계 — 장비 점검' }
$script:issues = 0
function Issue($m) { Warn $m; $script:issues++ }

# 1. 프로그램
Step 1 '프로그램'
$v = Get-NodeVersion
if ($v) { Ok "Node.js $v" } else { Bad 'Node.js 없음 → 1_처음설치.bat 실행'; $script:issues++ }
if (Test-Path (Join-Path $Helper 'node_modules\ffmpeg-static')) { Ok '송출 도우미 구성요소(FFmpeg) 설치됨' } else { Bad '송출 도우미 미설치 → 1_처음설치.bat 실행'; $script:issues++ }
$chrome = Find-Chrome
if ($chrome) { Ok ("브라우저: " + (Split-Path -Leaf $chrome)) } else { Bad '크롬(또는 엣지)이 없습니다 → https://www.google.com/chrome 설치'; $script:issues++ }
$cfg = Load-Cfg
if ($cfg.siteUrl) { Ok "사이트 주소: $($cfg.siteUrl)" } else { Issue '사이트 주소가 없습니다 → 1_처음설치.bat 또는 3_사이트업데이트.bat 실행' }

# 2. 카메라
Step 2 '카메라'
$cams = @(Get-PnpDevice -Class Camera, Image -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'OK' })
if ($cams.Count) { $cams | ForEach-Object { Say "    · $($_.FriendlyName)" Gray } } else { Say '    (윈도우에 등록된 카메라 장치 없음)' Gray }
$names = ($cams | ForEach-Object { $_.FriendlyName }) -join ' | '
$procs = (Get-Process -ErrorAction SilentlyContinue | ForEach-Object { $_.ProcessName }) -join ' | '
if ($names -match 'usb video|cam ?link|elgato|avermedia|capture|hdmi|ezcap|ugreen|canon|eos|magewell') { Ok 'R5 메인: 캡처카드(또는 캐논) 장치 확인' }
else { Issue 'R5 메인: 캡처카드가 보이지 않습니다 → HDMI·USB 3.0 연결, 카메라 전원, HDMI 출력 확인' }
if ($names -match 'gopro' -or $procs -match 'gopro') { Ok '고프로 전경: GoPro Webcam 확인' }
else { Issue '고프로 전경: GoPro Webcam 앱이 실행 중이 아닙니다 → 앱 실행 후 고프로 USB 연결' }
if ($procs -match 'camo|ivcam' -or $names -match 'camo|ivcam|iphone') { Ok '아이폰 이동: Camo/iVCam 실행 중' }
else { Issue '아이폰 이동: Camo 또는 iVCam이 실행 중이 아닙니다 → PC·아이폰 앱 실행 후 연결' }
$busy = $procs -match '(^| )(obs64|obs32|Zoom|Teams|ms-teams|Camera|WindowsCamera)( |$)'
if ($busy) { Issue '카메라를 점유할 수 있는 프로그램(OBS·줌·팀즈·카메라 앱)이 실행 중입니다 → 종료하세요' } else { Ok '카메라를 점유하는 다른 프로그램 없음' }

# 3. 인터넷
Step 3 '인터넷 업로드 속도 (유튜브 송출용)'
$mbps = $null
try {
  $size = 8MB
  $bytes = New-Object byte[] $size
  (New-Object Random).NextBytes($bytes)
  $sw = [Diagnostics.Stopwatch]::StartNew()
  Invoke-WebRequest -Uri 'https://speed.cloudflare.com/__up' -Method Post -Body $bytes -ContentType 'application/octet-stream' -UseBasicParsing -TimeoutSec 90 | Out-Null
  $sw.Stop()
  $mbps = [math]::Round(($size * 8 / 1000000) / $sw.Elapsed.TotalSeconds, 1)
} catch { Issue '업로드 속도를 측정하지 못했습니다 → 인터넷 연결 확인' }
if ($mbps) {
  Say "    측정값: 약 $mbps Mbps (단일 연결 측정이라 실제보다 조금 낮게 나올 수 있음)" Gray
  if ($mbps -ge 18) { Ok '1080p · 60fps까지 가능 (권장: 1080p · 30fps, 8,000kbps)' }
  elseif ($mbps -ge 12) { Ok '권장 화질: 1080p · 30fps (8,000kbps)' }
  elseif ($mbps -ge 7) { Issue '권장 화질: 720p · 30fps (4,500kbps) — 1080p는 끊길 수 있음' }
  else { Issue '업로드가 매우 느립니다 → 다른 회선(휴대폰 USB 테더링 등) 사용 권장. 최소 720p · 3,000kbps로 낮추기' }
}
if ($cfg.siteUrl) {
  try { Invoke-WebRequest -Uri $cfg.siteUrl -UseBasicParsing -TimeoutSec 15 | Out-Null; Ok '중계 사이트 접속 정상' } catch { Issue '중계 사이트에 접속할 수 없습니다 → 주소·인터넷 확인' }
}

# 4. 노트북
Step 4 '노트북 상태'
$bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
if ($bat) {
  if ($bat.BatteryStatus -eq 2) { Ok "전원 어댑터 연결됨 (배터리 $($bat.EstimatedChargeRemaining)%)" }
  else { Issue "배터리로 동작 중 ($($bat.EstimatedChargeRemaining)%) → 방송 중에는 전원 어댑터를 꼭 연결하세요" }
} else { Ok '전원: 데스크톱 또는 배터리 정보 없음' }
$gpus = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object { $_.Name })
$gpus | ForEach-Object { Say "    · 그래픽: $_" Gray }
$g = $gpus -join ' '
if ($g -match 'NVIDIA') { Ok '추천 인코더: NVIDIA 그래픽카드 (NVENC) — 방송 스튜디오 ⑤ 화질에서 선택' }
elseif ($g -match 'AMD|Radeon') { Ok '추천 인코더: AMD 그래픽카드 (AMF)' }
elseif ($g -match 'Intel') { Ok '추천 인코더: 인텔 내장그래픽 (QuickSync)' }
else { Ok '추천 인코더: 소프트웨어 x264' }
$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
if ($ram -lt 8) { Issue "메모리 ${ram}GB — 카메라 3대 + 1080p 송출에는 부족할 수 있음 (720p 권장)" } else { Ok "메모리 ${ram}GB" }
if (Test-Port 8890) { Ok '송출 도우미 실행 중' } else { Say '    송출 도우미: 아직 실행 전 (2_경기시작.bat이 자동 실행)' Gray }

Say ''
if ($script:issues -eq 0) { Say '  모든 점검 통과! 방송 준비가 되었습니다.' Green }
else { Say "  확인이 필요한 항목 $($script:issues)개 — 위의 [주의] 내용을 확인하세요." Yellow }
