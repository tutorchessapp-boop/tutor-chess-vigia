# Sobe o robô vigia para o GitHub (repositório tutorchessapp-boop/tutor-chess-vigia)
$ErrorActionPreference = "Stop"
function Git-Ok { param([string]$passo) if ($LASTEXITCODE -ne 0) { Write-Host ""; Write-Host "ERRO no passo: $passo. Mande print desta tela." -ForegroundColor Red; exit 1 } }

Set-Location "C:\Users\Matheus Braga\Projetos\tutor-chess-vigia"
New-Item -ItemType Directory -Force ".github\workflows" | Out-Null
Copy-Item "vigia.yml" ".github\workflows\vigia.yml" -Force
if (-not (Test-Path ".git")) { git init -b main | Out-Null; Git-Ok "criar repositorio" }
git config user.name "Tutor Chess"
git config user.email "tutorchess.app@gmail.com"
git config core.autocrlf false
git add .github vigia.mjs package.json LEIAME.md; Git-Ok "add"
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { git commit -m "Vigia do site: abre a cada 10 min e volta versao se quebrar"; Git-Ok "commit" }
git push https://github.com/tutorchessapp-boop/tutor-chess-vigia.git HEAD:main; Git-Ok "enviar para o GitHub"
Write-Host ""
Write-Host "PRONTO: robo enviado para o GitHub." -ForegroundColor Green
