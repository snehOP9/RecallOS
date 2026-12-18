$ErrorActionPreference='Stop'
$root=(Get-Location).Path
$dir=Join-Path $env:TEMP ("recallos-ci-"+[guid]::NewGuid())
New-Item -ItemType Directory $dir | Out-Null
git ls-files --cached --others --exclude-standard | ForEach-Object {
 $file=Join-Path $dir $_
 New-Item -ItemType Directory -Force (Split-Path $file) | Out-Null
 Copy-Item -LiteralPath $_ -Destination $file
}
Push-Location $dir
try {
 node ci.mjs
 $exit=$LASTEXITCODE
 Copy-Item docs/test-reports/2026-12-18-final.txt "$root/docs/test-reports"
}finally{Pop-Location}
Write-Output $dir
exit $exit
