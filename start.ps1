<#
.SYNOPSIS
  Sobe o ambiente de desenvolvimento local do Caderno de Bolso (API Flask + Web Vite).

.DESCRIPTION
  Compatível com PowerShell 7 e Windows PowerShell 5.1. Prepara a .venv do backend,
  as dependências do frontend, faz backup do banco e roda as migrações, depois abre
  as janelas da API (porta 5010) e do Web (porta 5183).
  Arquivo local de desenvolvimento.

.PARAMETER Admin
  Promove o e-mail informado a administrador e sai, sem subir nada.

.PARAMETER Convite
  Gera um convite de 7 dias, mostra o código e o link de cadastro e sai.

.PARAMETER RedefinirSenha
  Redefine a senha de quem a esqueceu: gera uma senha temporária (mostrada uma vez), encerra as sessões
  e obriga a troca no próximo acesso. A senha vale 24 horas. Não altera 2FA nem passkeys. Pede confirmação.

.PARAMETER SemNavegador
  Não abre o navegador ao final.

.EXAMPLE
  .\start.ps1
  Sobe a API e o Web e abre o navegador (no primeiro acesso, com um convite).

.EXAMPLE
  .\start.ps1 -Admin seu@email.com
  Promove a administrador a conta já cadastrada.

.EXAMPLE
  .\start.ps1 -Convite -SemNavegador
  Gera um convite de 7 dias e mostra o link.

.EXAMPLE
  .\start.ps1 -RedefinirSenha seu@email.com
  Gera uma senha temporária para a conta e sai.
#>
[CmdletBinding()]
param(
    [string]$Admin,
    [string]$RedefinirSenha,
    [switch]$Convite,
    [switch]$SemNavegador
)

$ErrorActionPreference = 'Stop'

# ---------- Caminhos (relativos a este script) ----------
$ProjectDir   = $PSScriptRoot
$BackendDir   = Join-Path $ProjectDir 'backend'
$FrontendDir  = Join-Path $ProjectDir 'frontend'
$VenvDir      = Join-Path $BackendDir '.venv'
$VenvPy       = Join-Path $VenvDir 'Scripts\python.exe'
$VenvActivate = Join-Path $VenvDir 'Scripts\Activate.ps1'
$ReqDev       = Join-Path $BackendDir 'requirements-dev.txt'
$ReqMain      = Join-Path $BackendDir 'requirements.txt'
$ReqStamp     = Join-Path $VenvDir '.req-stamp'
$DbFile       = Join-Path $BackendDir 'instance\app.db'
$BackupDir    = Join-Path $BackendDir 'instance\backups'
$BackupScript = Join-Path $BackendDir 'backup_db.py'
$LockFile     = Join-Path $FrontendDir 'package-lock.json'
$NodeModules  = Join-Path $FrontendDir 'node_modules'
$NodeStamp    = Join-Path $NodeModules '.caderno-lock-stamp'
$EnvFile      = Join-Path $BackendDir '.env'
$SecretFile   = Join-Path $BackendDir 'instance\dev-secret.key'

# ---------- Portas e endereços (próprias, para não colidir com outros projetos) ----------
$ApiPort      = 5010
$WebPort      = 5183
$WebUrl       = "http://localhost:$WebPort"
$HealthUrl    = "$WebUrl/api/v1/health"   # passa pelo proxy do Vite até a API
$TimeoutSec   = 60
$BackupsKeep  = 5
$ConviteMinutos = 10080   # 7 dias, usado por -Convite
$PrimeiroMinutos = 1440   # 1 dia, usado no primeiro acesso

# Chave de sessão do desenvolvimento (ver Initialize-SegredoDev). Fica só na memória deste script.
$ChaveDev      = $null
$SegredoCriado = $false

# ---------- Mensagens coloridas ----------
function Write-Passo($msg)  { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)     { Write-Host "[OK]    $msg" -ForegroundColor Green }
function Write-Info($msg)   { Write-Host "        $msg" -ForegroundColor Gray }
function Write-Aviso($msg)  { Write-Host "[AVISO] $msg" -ForegroundColor Yellow }
function Write-Erro($msg)   { Write-Host "[ERRO]  $msg" -ForegroundColor Red }

# ---------- Utilitários ----------
function Test-Comando([string]$nome) {
    return [bool](Get-Command $nome -ErrorAction SilentlyContinue)
}

# Aspas simples seguras para PowerShell (duplica apóstrofos).
function Quote-Ps([string]$texto) {
    return "'" + $texto.Replace("'", "''") + "'"
}

function Test-Porta([int]$porta) {
    $cliente = New-Object System.Net.Sockets.TcpClient
    try {
        $cliente.Connect('127.0.0.1', $porta)
        return $true
    } catch {
        return $false
    } finally {
        $cliente.Close()
    }
}

# Descreve quem está ouvindo na porta (só para a mensagem; nunca encerra nada).
function Get-DonoPorta([int]$porta) {
    try {
        $con = Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction Stop | Select-Object -First 1
        $proc = Get-Process -Id $con.OwningProcess -ErrorAction SilentlyContinue
        if ($proc) { return "$($proc.ProcessName) (PID $($proc.Id))" }
        return "PID $($con.OwningProcess)"
    } catch {
        return 'processo desconhecido'
    }
}

# SHA256 com .NET (Get-FileHash não existe em todas as versões do Windows PowerShell).
function Get-HashArquivo([string]$caminho) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.IO.File]::ReadAllBytes($caminho)
        return ([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '')
    } finally {
        $sha.Dispose()
    }
}

# Roda um executável sem que o stderr (avisos do pip, do Flask e do npm) vire erro do PowerShell.
# Devolve o código de saída e as linhas de saída.
function Invoke-Nativo([string]$exe, [string[]]$argumentos, [string]$pasta) {
    $anterior = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    # A CLI do Flask precisa da mesma chave da API (o 2FA é cifrado com ela). Volta ao valor anterior ao sair.
    $segredoAnterior = $env:SECRET_KEY
    if ($ChaveDev) { $env:SECRET_KEY = $ChaveDev }
    Push-Location -LiteralPath $pasta
    try {
        $saida = & $exe @argumentos 2>&1
        $codigo = $LASTEXITCODE
    } finally {
        Pop-Location
        $env:SECRET_KEY = $segredoAnterior
        $ErrorActionPreference = $anterior
    }
    return [pscustomobject]@{ Codigo = $codigo; Saida = @($saida) }
}

# Abre uma janela nova do PowerShell com o script em Base64 (evita problemas de aspas com caminhos).
# A chave de desenvolvimento segue por variável de ambiente só para o processo novo (herança), fora da linha de comando.
function Open-Janela([string]$shell, [string]$script) {
    $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
    $segredoAnterior = $env:SECRET_KEY
    if ($ChaveDev) { $env:SECRET_KEY = $ChaveDev }
    try {
        return Start-Process -FilePath $shell -PassThru -ArgumentList @('-NoLogo', '-NoExit', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $enc)
    } finally {
        $env:SECRET_KEY = $segredoAnterior
    }
}

# ---------- Chave de sessão do desenvolvimento ----------
# A chave fixa do código deixava qualquer um na rede forjar sessões. Aqui ela é aleatória, fica em
# backend\instance (ignorada pelo git) e nunca é exibida. Se o usuário já define SECRET_KEY (ambiente ou backend\.env), ela é respeitada.
function Test-SegredoDoUsuario {
    if (-not [string]::IsNullOrWhiteSpace($env:SECRET_KEY)) { return $true }
    if (Test-Path -LiteralPath $EnvFile) {
        return [bool](Select-String -LiteralPath $EnvFile -Pattern '^\s*SECRET_KEY\s*=\s*\S' -Quiet)
    }
    return $false
}

function Initialize-SegredoDev {
    Write-Passo 'Chave de sessão (SECRET_KEY)'
    if (Test-SegredoDoUsuario) {
        Write-Ok 'SECRET_KEY definida pelo usuário (ambiente ou backend\.env). Respeitada.'
        return
    }
    if (-not (Test-Path -LiteralPath $SecretFile)) {
        $pasta = Split-Path -Parent $SecretFile
        if (-not (Test-Path -LiteralPath $pasta)) { New-Item -ItemType Directory -Path $pasta | Out-Null }
        $bytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $chave = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
        [System.IO.File]::WriteAllText($SecretFile, $chave, (New-Object System.Text.UTF8Encoding($false)))
        $script:SegredoCriado = $true
        Write-Ok 'Chave aleatória criada em backend\instance\dev-secret.key (fora do git; não é exibida).'
    } else {
        Write-Ok 'Chave de desenvolvimento carregada (backend\instance\dev-secret.key).'
    }
    $script:ChaveDev = ([System.IO.File]::ReadAllText($SecretFile)).Trim()
}

# E-mails com 2FA ativo. Lê o banco só para leitura (mode=ro). Lista vazia se não for possível ler.
function Get-UsuariosComDoisFatores {
    $codigo = "import sqlite3,sys; c=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro', uri=True); print('\n'.join(r[0] for r in c.execute('SELECT email FROM users WHERE totp_enabled = 1')))"
    $r = Invoke-Nativo $VenvPy @('-c', $codigo, ($DbFile -replace '\\', '/')) $BackendDir
    if ($r.Codigo -ne 0) { return @() }
    return @($r.Saida | ForEach-Object { "$_".Trim() } | Where-Object { $_ -match '@' })
}

# Com a chave nova, as sessões antigas caem e o 2FA cifrado com a chave antiga deixa de decifrar.
function Show-AvisoSegredo([bool]$bancoExistia) {
    if (-not $script:SegredoCriado -or -not $bancoExistia) { return }
    Write-Aviso 'Chave de sessão nova: as sessões abertas antes foram encerradas. Entre de novo.'
    $emails = @(Get-UsuariosComDoisFatores)
    if ($emails.Count -gt 0) {
        Write-Aviso "$($emails.Count) usuário(s) com verificação em duas etapas (2FA) ativa não consegue(m) usar o código do app, porque o segredo do 2FA foi cifrado com a chave antiga."
        Write-Info 'Para liberar cada conta, rode na pasta backend (com a .venv ativa):'
        foreach ($email in $emails) { Write-Info "    flask user disable-2fa $email" }
        Write-Info 'Depois, a pessoa ativa o 2FA de novo em Perfil.'
    }
}

# ---------- Endereços da rede (celular e outros computadores) ----------
# Deixa de fora interfaces virtuais (WSL, Hyper-V, VMware, VirtualBox). Só informa; não mexe no firewall.
function Get-EnderecosRede {
    $virtuais = 'vEthernet|VMware|Hyper-V|WSL|VirtualBox|Loopback|TAP|Bluetooth'
    try {
        $indices = @{}
        Get-NetAdapter -ErrorAction Stop |
            Where-Object { $_.Status -eq 'Up' -and $_.Name -notmatch $virtuais -and $_.InterfaceDescription -notmatch $virtuais } |
            ForEach-Object { $indices[[int]$_.ifIndex] = $true }
        $ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
            Where-Object { $indices.ContainsKey([int]$_.InterfaceIndex) -and $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
            ForEach-Object { $_.IPAddress })
    } catch {
        return @()
    }
    # Rede local primeiro: 192.168.x.x, 10.x.x.x e 172.16 a 172.31.
    return @($ips | Sort-Object @{ Expression = { if ($_ -match '^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)') { 0 } else { 1 } } }, @{ Expression = { $_ } })
}

function Write-EnderecosRede {
    Write-Passo 'Acesso pela rede (celular ou outro computador)'
    $ips = Get-EnderecosRede
    if ($ips.Count -eq 0) {
        Write-Info 'Nenhum endereço de rede local encontrado. Acesse por localhost neste computador.'
        return
    }
    foreach ($ip in $ips) { Write-Info "http://$($ip):$WebPort" }
    Write-Aviso 'Use só em rede confiável (casa ou escritório). Quem alcança a porta vê a tela de entrada; a conta continua exigindo senha.'
    Write-Info "Se o celular não abrir, o Firewall do Windows pode estar bloqueando a porta $WebPort. Este script não cria nem altera regras do firewall."
}

function Get-ConviteDaSaida($saida) {
    return ($saida | ForEach-Object { "$_" } | Where-Object { $_ -match '^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$' } | Select-Object -First 1)
}

function Get-Contagem($saida) {
    $linha = $saida | ForEach-Object { "$_".Trim() } | Where-Object { $_ -match '^\d+$' } | Select-Object -Last 1
    if ($null -eq $linha) { return $null }
    return [int]$linha
}

# ---------- Passos ----------
function Initialize-Python {
    Write-Passo 'Ambiente Python (backend\.venv)'
    if (-not (Test-Path -LiteralPath $VenvPy)) {
        if (-not (Test-Comando 'py')) {
            throw "O launcher 'py' não foi encontrado. Instale o Python 3.12 (https://www.python.org/downloads/) marcando o launcher do Python."
        }
        Write-Aviso 'Ambiente virtual não encontrado. Criando com Python 3.12...'
        & py -3.12 -m venv $VenvDir
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $VenvPy)) {
            throw "Não foi possível criar a .venv com 'py -3.12'. Confira as versões instaladas com 'py -0'."
        }
        Write-Ok 'Ambiente virtual criado.'
    } else {
        Write-Ok 'Ambiente virtual encontrado.'
    }

    # Carimbo: hash dos dois arquivos de requisitos. Mudou, reinstala.
    $hashAtual = (Get-HashArquivo $ReqMain) + (Get-HashArquivo $ReqDev)
    $hashSalvo = if (Test-Path -LiteralPath $ReqStamp) { (Get-Content -LiteralPath $ReqStamp -Raw).Trim() } else { '' }
    if ($hashSalvo -ne $hashAtual) {
        Write-Aviso 'Instalando dependências do backend (requirements-dev.txt)...'
        & $VenvPy -m pip install -r $ReqDev
        if ($LASTEXITCODE -ne 0) {
            throw 'Falha ao instalar as dependências do backend (pip). Veja o erro acima.'
        }
        Set-Content -LiteralPath $ReqStamp -Value $hashAtual -Encoding ASCII
        Write-Ok 'Dependências do backend instaladas.'
    } else {
        Write-Ok 'Dependências do backend em dia.'
    }
}

function Initialize-Node {
    Write-Passo 'Dependências do frontend (node_modules)'
    if (-not (Test-Comando 'npm')) {
        throw "O 'npm' não foi encontrado. Instale o Node.js LTS (https://nodejs.org/)."
    }
    $lockHash = Get-HashArquivo $LockFile
    $precisaCi = $false
    if (-not (Test-Path -LiteralPath $NodeModules)) {
        Write-Aviso 'node_modules não encontrado. Instalando pelo package-lock.json (npm ci)...'
        $precisaCi = $true
    } elseif (-not (Test-Path -LiteralPath $NodeStamp)) {
        # Já existe: só registra o carimbo, sem reinstalar.
        Set-Content -LiteralPath $NodeStamp -Value $lockHash -Encoding ASCII
        Write-Ok 'node_modules encontrado (carimbo criado).'
    } elseif ((Get-Content -LiteralPath $NodeStamp -Raw).Trim() -ne $lockHash) {
        Write-Aviso 'package-lock.json mudou desde a última instalação. Reinstalando (npm ci)...'
        $precisaCi = $true
    } else {
        Write-Ok 'node_modules em dia.'
    }
    if ($precisaCi) {
        # npm ci não altera o package-lock.json.
        $ci = Invoke-Nativo 'npm.cmd' @('ci') $FrontendDir
        $ci.Saida | ForEach-Object { Write-Host "        $_" }
        if ($ci.Codigo -ne 0) { throw 'npm ci falhou. Veja o erro acima.' }
        Set-Content -LiteralPath $NodeStamp -Value $lockHash -Encoding ASCII
        Write-Ok 'node_modules instalado.'
    }
}

function Initialize-Banco {
    Initialize-SegredoDev
    $bancoExistia = Test-Path -LiteralPath $DbFile
    Write-Passo 'Banco de dados (backup e migrações)'
    if (Test-Path -LiteralPath $DbFile) {
        $backup = Invoke-Nativo $VenvPy @($BackupScript, $DbFile, $BackupDir, '--keep', "$BackupsKeep") $BackendDir
        if ($backup.Codigo -ne 0) { throw "Falha ao fazer backup do banco: $($backup.Saida -join ' ')" }
        Write-Ok "Backup feito em backend\instance\backups (mantidos os $BackupsKeep mais recentes)."
    } else {
        Write-Info 'Banco ainda não existe: nada para copiar.'
    }
    $mig = Invoke-Nativo $VenvPy @('-m', 'flask', 'db', 'upgrade') $BackendDir
    $mig.Saida | ForEach-Object { Write-Host "        $_" }
    if ($mig.Codigo -ne 0) { throw 'flask db upgrade falhou. Veja o erro acima.' }
    Write-Ok 'Banco atualizado.'
    Show-AvisoSegredo $bancoExistia
}

function Get-QuantidadeUsuarios {
    $r = Invoke-Nativo $VenvPy @('-m', 'flask', 'user', 'count') $BackendDir
    $n = Get-Contagem $r.Saida
    if ($null -eq $n -or $r.Codigo -ne 0) { throw "Não consegui contar os usuários: $($r.Saida -join ' ')" }
    return $n
}

function New-Convite([int]$minutos) {
    $r = Invoke-Nativo $VenvPy @('-m', 'flask', 'invite', 'create', '--count', '1', '--minutes', "$minutos") $BackendDir
    $codigo = Get-ConviteDaSaida $r.Saida
    if ($r.Codigo -ne 0 -or -not $codigo) { throw "Não consegui gerar o convite: $($r.Saida -join ' ')" }
    return $codigo
}

function Assert-Portas {
    Write-Passo "Portas (API $ApiPort, Web $WebPort)"
    if (Test-Porta $ApiPort) {
        throw "A porta $ApiPort (API) já está em uso por $(Get-DonoPorta $ApiPort). Feche esse processo e rode de novo. O script não encerra processos."
    }
    if (Test-Porta $WebPort) {
        throw "A porta $WebPort (Web) já está em uso por $(Get-DonoPorta $WebPort). Feche esse processo e rode de novo. O script não encerra processos."
    }
    Write-Ok 'Portas livres.'
}

# ---------- Fluxo principal ----------
try {
    Write-Host 'Caderno de Bolso - ambiente de desenvolvimento local' -ForegroundColor Magenta

    # Modo -Admin: só promove e sai.
    if ($Admin) {
        Initialize-Python
        Initialize-Banco
        Write-Passo "Promovendo $Admin a administrador"
        $prom = Invoke-Nativo $VenvPy @('-m', 'flask', 'user', 'promote', $Admin) $BackendDir
        $prom.Saida | ForEach-Object { Write-Host "        $_" }
        if ($prom.Codigo -ne 0) { throw 'Não foi possível promover. Confira se o e-mail já tem cadastro.' }
        Write-Ok 'Pronto.'
        exit 0
    }

    # Modo -RedefinirSenha: pede confirmação, gera a senha temporária (uma vez) e sai.
    if ($RedefinirSenha) {
        Initialize-Python
        Initialize-Banco
        Write-Passo "Redefinindo a senha de $RedefinirSenha"
        Write-Info 'As sessões da conta serão encerradas. 2FA e passkeys não mudam.'
        $confirma = Read-Host 'Continuar? (s/N)'
        if ($confirma -notmatch '^(s|S|sim|SIM)$') { Write-Aviso 'Cancelado. Nenhuma senha foi alterada.'; exit 0 }
        $red = Invoke-Nativo $VenvPy @('-m', 'flask', 'user', 'reset-password', $RedefinirSenha, '--yes') $BackendDir
        $red.Saida | ForEach-Object { Write-Host "        $_" }
        if ($red.Codigo -ne 0) { throw 'Não foi possível redefinir. Confira se o e-mail tem cadastro.' }
        Write-Ok 'Pronto. Entregue a senha temporária ao usuário por um canal seguro.'
        exit 0
    }

    # Modo -Convite: gera o convite de 7 dias e sai.
    if ($Convite) {
        Initialize-Python
        Initialize-Banco
        Write-Passo 'Gerando convite de 7 dias'
        $codigo = New-Convite $ConviteMinutos
        Write-Ok "Código: $codigo"
        Write-Info "Link: $WebUrl/cadastro#convite=$codigo"
        $ipsConvite = Get-EnderecosRede
        if ($ipsConvite.Count -gt 0) { Write-Info "Pela rede (celular): http://$($ipsConvite[0]):$WebPort/cadastro#convite=$codigo" }
        Write-Info 'Suba o ambiente com .\start.ps1 para abrir o cadastro. Validade: 7 dias.'
        exit 0
    }

    # Modo normal: sobe API e Web.
    Assert-Portas
    Initialize-Python
    Initialize-Node
    Initialize-Banco

    Write-Passo 'Janelas da API e do Web'
    $shell = 'powershell'
    if (Test-Comando 'pwsh') { $shell = 'pwsh' }
    Write-Info "Usando o shell: $shell"

    # Lembretes por push no localhost usam o contato VAPID de teste abaixo. Ele não foi verificado com os serviços
    # de push (eles podem recusar um contato que não é de verdade, e isso só afeta a entrega dos avisos, não o caderno).
    # Para trocar, defina a variável de ambiente VAPID_SUBJECT antes de rodar o start.ps1 (ex.: mailto:voce@seudominio.exemplo).
    $apiScript = @(
        "`$Host.UI.RawUI.WindowTitle = 'Caderno de Bolso - API'",
        "Set-Location -LiteralPath $(Quote-Ps $BackendDir)",
        "& $(Quote-Ps $VenvActivate)",
        "# Lembretes por push ligados por padrão no localhost (contexto seguro). Contato neutro; troque se quiser.",
        "if (-not `$env:PUSH_NOTIFICATIONS) { `$env:PUSH_NOTIFICATIONS = 'true' }",
        "if (-not `$env:VAPID_SUBJECT) { `$env:VAPID_SUBJECT = 'mailto:dev@example.com' }",
        "& $(Quote-Ps $VenvPy) servir_dev.py --host 127.0.0.1 --port $ApiPort"
    ) -join "`n"

    $webScript = @(
        "`$Host.UI.RawUI.WindowTitle = 'Caderno de Bolso - Web'",
        "Set-Location -LiteralPath $(Quote-Ps $FrontendDir)",
        "npm run dev -- --strictPort --port $WebPort"
    ) -join "`n"

    $janelaApi = Open-Janela -shell $shell -script $apiScript
    Write-Ok "Janela da API aberta (PID $($janelaApi.Id), http://127.0.0.1:$ApiPort)."
    $janelaWeb = Open-Janela -shell $shell -script $webScript
    Write-Ok "Janela do Web aberta (PID $($janelaWeb.Id), $WebUrl)."

    # Primeiro acesso: sem usuário, gera convite e leva direto ao cadastro.
    $usuarios = Get-QuantidadeUsuarios
    $destino = $WebUrl
    $primeiroAcesso = ($usuarios -eq 0)
    if ($primeiroAcesso) {
        Write-Passo 'Primeiro acesso: nenhum usuário cadastrado'
        $codigo = New-Convite $PrimeiroMinutos
        Write-Ok "Convite de 1 dia: $codigo"
        $destino = "$WebUrl/cadastro#convite=$codigo"
    } else {
        Write-Info "$usuarios usuário(s) cadastrado(s)."
    }

    Write-Passo "Aguardando o ambiente em $HealthUrl (até $TimeoutSec s)"
    $inicio = Get-Date
    $pronto = $false
    while (((Get-Date) - $inicio).TotalSeconds -lt $TimeoutSec) {
        try {
            $resp = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 3
            if ($resp.StatusCode -eq 200) { $pronto = $true; break }
        } catch {
            # Ainda não respondeu; tenta de novo.
        }
        Start-Sleep -Milliseconds 1000
    }

    if ($pronto) {
        Write-Ok 'API respondendo pelo proxy do Web.'
        if (-not $SemNavegador) {
            Start-Process $destino
            Write-Ok 'Navegador aberto.'
        } else {
            Write-Info "Abra no navegador: $destino"
        }
    } else {
        Write-Aviso "O ambiente não respondeu em $TimeoutSec s. Veja as janelas 'Caderno de Bolso - API' e '- Web'."
    }

    Write-EnderecosRede
    Write-Host ''
    Write-Info "Janela API: PID $($janelaApi.Id). Janela Web: PID $($janelaWeb.Id). Feche as janelas para parar."
    if ($primeiroAcesso) {
        Write-Host ''
        Write-Host 'Depois de criar sua conta com o convite, promova-se a administrador com:' -ForegroundColor Yellow
        Write-Host '    .\start.ps1 -Admin seu@email.com' -ForegroundColor Yellow
    }
} catch {
    Write-Erro $_.Exception.Message
    exit 1
}
