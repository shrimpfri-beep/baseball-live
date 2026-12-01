# 1_처음설치 — Node.js · 송출 도우미 · 사이트 배포 · 바탕화면 바로가기
. (Join-Path $PSScriptRoot 'common.ps1')
Title '야구 라이브 중계 — 처음 설치 (한 번만 실행)'

# 0. 인터넷에서 받은 파일 차단 해제
Get-ChildItem -Path $Root -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue

# 1. Node.js
Step 1 'Node.js 확인'
$v = Get-NodeVersion
if (-not $v) {
  Warn 'Node.js가 설치되어 있지 않습니다.'
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    $a = Read-Host '  지금 자동으로 설치할까요? (Y/n)'
    if ($a -ne 'n' -and $a -ne 'N') {
      winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
      Refresh-Path
      $v = Get-NodeVersion
    }
  }
}
if (-not $v) {
  Bad 'Node.js를 설치한 뒤 이 파일을 다시 실행하세요. (설치 페이지를 엽니다)'
  Start-Process 'https://nodejs.org/ko'
  exit 1
}
Ok "Node.js $v"

# 2. 송출 도우미
Step 2 '송출 도우미 구성요소 설치 (FFmpeg 포함, 1~2분)'
Push-Location $Helper
& npm install --omit=dev --no-audit --no-fund
$e = $LASTEXITCODE
Pop-Location
if ($e -ne 0) { Bad '설치 실패 — 인터넷 연결을 확인하고 다시 실행하세요.'; exit 1 }
Ok '송출 도우미 준비 완료'

# 3. 사이트 배포 도구
Step 3 '사이트 배포 도구(wrangler) 설치'
Push-Location $Site
& npm install --no-audit --no-fund
$e = $LASTEXITCODE
Pop-Location
if ($e -ne 0) { Bad '설치 실패 — 인터넷 연결을 확인하세요.'; exit 1 }
Ok '배포 도구 준비 완료'

# 4. Cloudflare 로그인
Step 4 'Cloudflare 로그인 확인'
Push-Location $Site
$who = (& npx wrangler whoami 2>&1 | Out-String)
if ($who -match 'not authenticated' -or $who -match 'You are not' -or $LASTEXITCODE -ne 0) {
  Say '  브라우저가 열리면 Cloudflare에 로그인하고 [Allow]를 누르세요.' Yellow
  & npx wrangler login
}
Pop-Location
Ok 'Cloudflare 로그인 완료'

# 5. 배포
Step 5 '중계 사이트 배포'
$url = Deploy-Site
if (-not $url) { Bad '배포 실패 — 화면의 오류를 확인한 뒤 3_사이트업데이트.bat로 다시 시도하세요.'; exit 1 }
$cfg = Load-Cfg
$cfg.siteUrl = $url
Save-Cfg $cfg
Ok "사이트 주소: $url  (설정.json에 저장)"

# 6. 바로가기
Step 6 '바탕화면 바로가기 만들기'
$a1 = New-Shortcut '야구중계 시작' (Join-Path $Root '2_경기시작.bat') 137
$a2 = New-Shortcut '야구중계 장비점검' (Join-Path $Root '4_장비점검.bat') 23
if ($a1 -and $a2) { Ok '바탕화면에 [야구중계 시작] [야구중계 장비점검] 생성' } else { Warn '바로가기를 만들지 못했습니다. 폴더의 bat 파일을 직접 실행하세요.' }

Title '설치 완료!'
Say "  사이트: $url" Green
Say '  경기 당일에는 바탕화면 [야구중계 시작]만 실행하면 됩니다.' White
Say '  (먼저 [야구중계 장비점검]으로 카메라·인터넷 속도를 확인하는 것을 권장)' Gray
