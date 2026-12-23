# Builds test\onizleme.html: the real Kod.gs and index.html with in-memory Google services.
# Keep this file ASCII only (Windows PowerShell 5.1).
$kok = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Read-Metin($yol) { [IO.File]::ReadAllText((Join-Path $kok $yol), $utf8) }
$betik = ''
foreach ($d in 'test\sahte.js', 'Kod.gs', 'test\testler.js') { $betik += "<script>`n" + (Read-Metin $d) + "`n</script>`n" }
$sayfa = (Read-Metin 'index.html').Replace('<script src="ayar.js"></script>', '')
$yer = $sayfa.IndexOf('<style>')
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'onizleme.html'), $sayfa.Insert($yer, $betik), $utf8)
