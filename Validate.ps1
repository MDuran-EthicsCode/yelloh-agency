$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$project = 'crud-verify-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
$webBuilt = $false
try {
    & docker compose -p $project -f compose.verify.yaml up --build --abort-on-container-exit --exit-code-from tests
    if ($LASTEXITCODE -ne 0) { throw 'Migration or CRUD tests failed. This project is not ready.' }
    & docker build --tag "$project-web" ./frontend
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed. This project is not ready.' }
    $webBuilt = $true
    Write-Host 'PostgreSQL migration, CRUD tests and frontend build passed. Check the UI in your browser next.'
} finally {
    $ErrorActionPreference = 'Continue'
    & docker compose -p $project -f compose.verify.yaml down --volumes --remove-orphans --rmi local
    if ($webBuilt) { & docker image rm "$project-web" }
}
