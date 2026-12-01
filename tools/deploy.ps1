# 3_사이트업데이트 — 수정한 중계 사이트를 Cloudflare에 다시 배포
. (Join-Path $PSScriptRoot 'common.ps1')
Title '야구 라이브 중계 — 사이트 업데이트(재배포)'

if (-not (Get-NodeVersion)) { Bad 'Node.js 없음 → 1_처음설치.bat을 먼저 실행하세요.'; exit 1 }
if (-not (Test-Path (Join-Path $Site 'node_modules'))) {
  Step 1 '배포 도구 설치'
  Push-Location $Site; & npm install --no-audit --no-fund; Pop-Location
}
Step 2 '배포'
$url = Deploy-Site
if (-not $url) { Bad '배포 실패 — 화면의 오류를 확인하세요. (로그인 만료 시: site 폴더에서 npx wrangler login)'; exit 1 }
$cfg = Load-Cfg
$cfg.siteUrl = $url
Save-Cfg $cfg
Ok "배포 완료: $url"
Say '  열려 있는 중계 화면은 새로고침(F5)하면 새 버전이 적용됩니다. (방송 중에는 스튜디오 새로고침 금지)' Yellow
