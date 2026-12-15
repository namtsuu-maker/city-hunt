$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Run-Checked([string]$exe, [string[]]$arguments) {
  & $exe @arguments
  if ($LASTEXITCODE -ne 0) { throw "Polecenie $exe nie powiodlo sie (kod $LASTEXITCODE)." }
}
foreach ($cmd in @('git','gh','node','npm.cmd')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Brak $cmd. Zainstaluj wymagania z instrukcji i otworz ponownie PowerShell." }
}
$keytool = Get-Command keytool -ErrorAction SilentlyContinue
if ($keytool) { $keytool = $keytool.Source } else {
  $keytool = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr\bin\keytool.exe'
  if (-not (Test-Path $keytool)) { throw 'Brak keytool. Zainstaluj JDK 17 i dodaj je do PATH.' }
}
if (Test-Path .git) { throw 'Ten folder ma juz repozytorium Git. Nie uruchamiaj inicjalizacji drugi raz. Zobacz instrukcje odzyskiwania.' }
Write-Host 'City Hunt: kod i APK beda publicznie dostepne na GitHub. Dane gry pozostaja na Cloudflare; klucz podpisu bedzie sekretem GitHub.'
if ((Read-Host 'Czy zgadzasz sie na PUBLICZNE repozytorium? Wpisz TAK') -ne 'TAK') { throw 'Anulowano.' }
& gh auth status
if ($LASTEXITCODE -ne 0) { Run-Checked 'gh' @('auth','login','--hostname','github.com','--git-protocol','https','--web') }
Run-Checked 'gh' @('auth','refresh','-h','github.com','-s','workflow')
Run-Checked 'gh' @('auth','setup-git')
$owner = (& gh api user --jq '.login').Trim()
if ($LASTEXITCODE -ne 0 -or -not $owner) { throw 'Nie mozna odczytac konta GitHub.' }
$repoName = Read-Host 'Nazwa NOWEGO repozytorium (Enter = city-hunt)'
if (-not $repoName) { $repoName = 'city-hunt' }
if ($repoName -notmatch '^[A-Za-z0-9_.-]+$') { throw 'Nieprawidlowa nazwa repozytorium.' }
$repo = "$owner/$repoName"
$server = (Read-Host 'Adres istniejacego serwera HTTPS (Enter = wdroz nowy Cloudflare Worker)').Trim().TrimEnd('/')
if (-not $server) {
  Push-Location server
  try {
    Run-Checked 'npm.cmd' @('install')
    Run-Checked 'npm.cmd' @('test')
    Run-Checked 'npx.cmd' @('wrangler','login')
    Run-Checked 'npm.cmd' @('run','deploy')
    $server = (Read-Host 'Wklej adres HTTPS workers.dev z wyniku wdrozenia').Trim().TrimEnd('/')
  } finally { Pop-Location }
}
if ($server -notmatch '^https://[A-Za-z0-9.-]+$') { throw 'Nieprawidlowy adres HTTPS.' }
$health = Invoke-RestMethod $server
if ($health.service -ne 'City Hunt') { throw 'Pod tym adresem nie odpowiada serwer City Hunt.' }
# Signing key lives OUTSIDE the project, never commit it.
$keyDir = Join-Path $env:LOCALAPPDATA "CityHunt\Signing\$owner-$repoName"
New-Item -ItemType Directory -Force $keyDir | Out-Null
$keyPath = Join-Path $keyDir 'cityhunt.p12'
$passPath = Join-Path $keyDir 'password.dpapi'
if ((Test-Path $keyPath) -xor (Test-Path $passPath)) { throw 'Niekompletna kopia klucza. Nie tworz nowego klucza bez odzyskania starego.' }
if (-not (Test-Path $keyPath)) {
  $password = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
  Run-Checked $keytool @('-genkeypair','-keystore',$keyPath,'-storetype','PKCS12','-storepass',$password,'-keypass',$password,'-alias','cityhunt','-keyalg','RSA','-keysize','2048','-validity','10000','-dname','CN=City Hunt')
  ConvertTo-SecureString $password -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $passPath
} else {
  $secure = Get-Content $passPath | ConvertTo-SecureString
  $password = [System.Net.NetworkCredential]::new('', $secure).Password
}
Write-Host "Kopia klucza (nie udostepniaj): $keyDir"
Write-Host 'Zachowaj tez haslo w bezpiecznym menedzerze hasel; plik DPAPI dziala tylko na tym koncie Windows.'
if ((Read-Host 'Wpisz TAK, aby wyswietlic haslo do zapisania w menedzerze hasel') -eq 'TAK') { Write-Host $password; Read-Host 'Nacisnij Enter po zapisaniu hasla' | Out-Null }
Run-Checked 'gh' @('repo','create',$repo,'--public')
# Send secrets through stdin rather than command line.
[Convert]::ToBase64String([IO.File]::ReadAllBytes($keyPath)) | gh secret set CITYHUNT_KEYSTORE_B64 --repo $repo
if ($LASTEXITCODE -ne 0) { throw 'Nie ustawiono sekretu klucza.' }
$password | gh secret set CITYHUNT_KEY_PASSWORD --repo $repo
if ($LASTEXITCODE -ne 0) { throw 'Nie ustawiono sekretu hasla.' }
Run-Checked 'gh' @('variable','set','CITYHUNT_SERVER','--body',$server,'--repo',$repo)
Run-Checked 'git' @('init','-b','main')
Run-Checked 'git' @('config','user.name',$owner)
Run-Checked 'git' @('config','user.email',"$owner@users.noreply.github.com")
Run-Checked 'git' @('add','.')
Run-Checked 'git' @('commit','-m','Initial City Hunt release with updater')
Run-Checked 'git' @('remote','add','origin',"https://github.com/$repo.git")
Run-Checked 'git' @('push','-u','origin','main')
Write-Host "Kompilacja: https://github.com/$repo/actions"
Write-Host "APK po udanej kompilacji: https://github.com/$repo/releases/latest/download/CityHunt.apk"
Start-Process "https://github.com/$repo/actions"
