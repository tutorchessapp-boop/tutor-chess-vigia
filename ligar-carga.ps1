# Sobe o teste de carga para o GitHub (repositório tutorchessapp-boop/tutor-chess-vigia, branch "carga").
# Ao chegar lá, o GitHub Actions roda o teste sozinho: 4 computadores do GitHub, 250 -> 500 -> 750 -> 1000 usuários.
# Não mexe na branch main nem no vigia.
$ErrorActionPreference = "Stop"
function Git-Ok { param([string]$passo) if ($LASTEXITCODE -ne 0) { Write-Host ""; Write-Host "ERRO no passo: $passo. Mande print desta tela." -ForegroundColor Red; exit 1 } }

Set-Location "C:\Users\Matheus Braga\Projetos\tutor-chess-vigia"
git config user.name "Tutor Chess"
git config user.email "tutorchess.app@gmail.com"
git config core.autocrlf false
git switch -C carga main; Git-Ok "criar a branch carga"
New-Item -ItemType Directory -Force ".github\workflows" | Out-Null
Copy-Item "carga.yml" ".github\workflows\carga.yml" -Force
git add ".github\workflows\carga.yml" carga.mjs juntar-carga.mjs carga.yml ligar-carga.ps1; Git-Ok "add"
git commit -m "Teste de carga (so leitura): 250, 500, 750 e 1000 usuarios"; Git-Ok "commit"
git push -f https://github.com/tutorchessapp-boop/tutor-chess-vigia.git carga:carga; Git-Ok "enviar para o GitHub"
git switch main | Out-Null
Write-Host ""
Write-Host "PRONTO: o teste de carga começou no GitHub. Acompanhe em:" -ForegroundColor Green
Write-Host "https://github.com/tutorchessapp-boop/tutor-chess-vigia/actions"
