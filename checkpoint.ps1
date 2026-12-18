param([string]$phase)
$dir='C:\mnt\user-data\outputs'
New-Item -ItemType Directory -Force $dir | Out-Null
$files=git ls-files --cached --others --exclude-standard
$files | tar.exe -a -cf "$dir\recallos-$phase.zip" -T -
if($LASTEXITCODE){throw 'archive error'}
Get-Item "$dir\recallos-$phase.zip" | Select-Object Name,Length
