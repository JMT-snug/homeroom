# Apps Script 에 코드를 올리고, 홈페이지가 쓰는 배포를 새 버전으로 바꿉니다.
#
#   사용법:  ./tools/push-gs.ps1 "무엇을 바꿨는지"
#
# 처음 한 번만:  npm i -g @google/clasp   그리고   clasp login
# (선생님 계정으로 로그인해야 합니다. 로그인 정보는 집 폴더의 .clasprc.json 에 들어가고
#  저장소에는 올라가지 않습니다.)

param([string]$Message = "업데이트")

# 홈페이지의 assets/config.js 가 부르는 바로 그 배포입니다. 이 값을 바꾸면 주소가 달라집니다.
$Deployment = 'AKfycbwCmh0Q3uqquE53k0gCt3fgEnbCW2_fitGqLq3hm8EucU2VKZlz_OK9AAINO2Z-pOav'

Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host "`n[1/3] 코드 올리는 중..." -ForegroundColor Cyan
clasp push --force
if ($LASTEXITCODE -ne 0) { throw "clasp push 실패. clasp login 이 되어 있는지 보세요." }

Write-Host "`n[2/3] 새 버전 만드는 중..." -ForegroundColor Cyan
$out = clasp create-version $Message 2>&1 | Out-String
Write-Host $out.Trim()
if ($out -notmatch 'version\s+(\d+)') { throw "버전 번호를 읽지 못했습니다." }
$version = $Matches[1]

Write-Host "`n[3/3] 배포를 버전 $version 로 바꾸는 중..." -ForegroundColor Cyan
clasp update-deployment -V $version -d $Message $Deployment
if ($LASTEXITCODE -ne 0) { throw "배포 갱신 실패." }

Write-Host "`n끝났습니다. 홈페이지가 쓰는 주소는 그대로이고, 내용만 버전 $version 로 바뀌었습니다." -ForegroundColor Green
