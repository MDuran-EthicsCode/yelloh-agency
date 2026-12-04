$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!(Test-Path -LiteralPath '.env')) {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $password = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
    [IO.File]::WriteAllText((Join-Path $PSScriptRoot '.env'), "POSTGRES_PASSWORD=$password`nAPI_PORT=8010`nWEB_PORT=5174`n")
}
& docker compose up -d --build --wait
if ($LASTEXITCODE -ne 0) { throw 'Startup failed. Run docker compose logs --tail 80.' }
Write-Host 'Started. Default URL: http://localhost:5174 (see WEB_PORT in .env if changed).'
