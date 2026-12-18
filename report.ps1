param([string]$suite="final",[string]$command="npm.cmd run check")
$report="docs/test-reports/2026-12-18-$suite.txt"
"Command $command on Windows, Node $(node -v), npm $(npm.cmd -v)" | Set-Content $report
Invoke-Expression "$command 2>&1" | Out-File $report -Append -Encoding utf8
$code=$LASTEXITCODE
"Exit $code. NOT RUN suites listed in docs/TESTING.md" | Out-File $report -Append -Encoding utf8
Get-Content $report -Tail 22
exit $code
