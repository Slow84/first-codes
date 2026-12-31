# SLOWORLD 배포 + 자동 검증 스크립트
# 사용법 (PowerShell, 프로젝트 폴더에서):  .\deploy.ps1
# 하는 일: 1) 변경사항 확인 2) wrangler deploy 3) 실제 사이트 응답 검증(상태코드 + <title> + 본문)
$ErrorActionPreference = 'Stop'
$base = 'https://sloworld.xyz'

# 1) git에 커밋 안 된 변경이 있으면 알려준다 (배포는 막지 않음)
$dirty = git status --porcelain
if ($dirty) { Write-Host "[알림] 아직 커밋 안 된 변경이 있어요:`n$dirty`n" -ForegroundColor Yellow }

# 2) 배포
npx wrangler deploy
if ($LASTEXITCODE -ne 0) { Write-Host '[실패] wrangler deploy 오류' -ForegroundColor Red; exit 1 }

# 3) 검증할 주소 목록 (새 페이지를 만들면 여기에 한 줄 추가!)
$paths = @(
  '/economy/compound-interest.html', '/en/economy/compound-interest.html',
  '/economy/what-is-stock.html', '/en/economy/what-is-stock.html', '/economy/what-is-bond.html', '/en/economy/what-is-bond.html',
  '/economy/what-is-etf.html', '/en/economy/what-is-etf.html', '/economy/what-is-crypto.html', '/en/economy/what-is-crypto.html',
  '/economy/diversification.html', '/en/economy/diversification.html', '/economy/saving-vs-investing.html', '/en/economy/saving-vs-investing.html',
  '/economy/inflation.html', '/en/economy/inflation.html', '/economy/interest-rate.html', '/en/economy/interest-rate.html',
  '/economy/exchange-rate.html', '/en/economy/exchange-rate.html', '/economy/economic-indicators.html', '/en/economy/economic-indicators.html',
  '/economy/retirement-planning.html', '/en/economy/retirement-planning.html',
  '/economy/credit-score.html', '/en/economy/credit-score.html',
  '/economy/emergency-fund.html', '/en/economy/emergency-fund.html', '/economy/deposit-protection.html', '/en/economy/deposit-protection.html', '/economy/income-tax-basics.html', '/en/economy/income-tax-basics.html',
  '/', '/ko/', '/economy/', '/en/economy/', '/life/', '/en/life/', '/en/life/play.html', '/crypto/', '/etc/', '/real-estate/', '/ai/', '/ai/tips.html', '/en/ai/tips.html', '/ai/programs.html', '/ai/weekly.html', '/life/cooking-game.html', '/en/life/cooking-game.html',
  '/privacy.html', '/inquiry.html', '/sitemap.html', '/ads.txt', '/robots.txt', '/sitemap.xml', '/favicon.ico', '/favicon.svg', '/apple-touch-icon.png', '/assets/og/home-ko.jpg', '/assets/og/home-en.jpg', '/assets/og/economy.jpg', '/assets/og/life.jpg', '/assets/og/crypto.jpg', '/assets/og/real-estate.jpg', '/assets/og/ai.jpg', '/assets/og/etc.jpg', '/assets/og/cooking.jpg',
  '/assets/nav.js', '/assets/style.css', '/assets/ai.css', '/assets/hero-stars.js'
)
Start-Sleep -Seconds 3   # 전 세계 서버에 퍼지는 시간을 잠깐 기다림
# 한글의 UTF-8 바이트(EA~ED + 연속 바이트 2개)를 Latin-1 또는 Windows-1252로 잘못 읽은 경우
$continuation = '[\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013-\u2014\u2018-\u201A\u201C-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]'
$mojibake = "[\u00EA-\u00ED]${continuation}{2}|\u00EB\u00EB\u00A4\u00EC|\uFFFD"
$fail = 0
foreach ($p in $paths) {
  try {
    $r = Invoke-WebRequest -Uri ($base + $p + '?_=' + (Get-Date).Ticks) -UseBasicParsing -Headers @{ 'Cache-Control' = 'no-cache' }
    $body = $r.Content
    $problems = @()
    if ($r.StatusCode -ne 200) { $problems += "상태코드 $($r.StatusCode)" }
    if ($p -like '*.html' -or $p.EndsWith('/') -or $p -eq '/') {
      # charset이 없으면 PowerShell 5.1의 Content가 정상 한글도 깨뜨린다.
      $body = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
      if ($body -notmatch '<title>\s*[^<\s][^<]*</title>') { $problems += '<title> 비어있음/없음' }
      if ($body -cmatch $mojibake) { $problems += '글자 깨짐(mojibake) 의심' }
    }
    if ($body.Length -lt 20) { $problems += '본문이 거의 비어있음' }
    if ($problems.Count) { $fail++; Write-Host "[X] $p -> $($problems -join ', ')" -ForegroundColor Red }
    else { Write-Host "[OK] $p" -ForegroundColor Green }
  } catch {
    $fail++; Write-Host "[X] $p -> 접속 실패: $($_.Exception.Message)" -ForegroundColor Red
  }
}
if ($fail) { Write-Host "`n검증 실패 $fail 건 - '됐다'고 보고하지 말고 위 항목을 먼저 확인하세요." -ForegroundColor Red; exit 1 }
Write-Host "`n모든 주소 검증 통과" -ForegroundColor Green
