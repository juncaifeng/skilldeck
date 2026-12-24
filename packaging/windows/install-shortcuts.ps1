param(
    [ValidateSet('Install', 'Uninstall')]
    [string]$Action = 'Install',
    [string]$AppName = 'SkillDeck',
    [string]$ExeName = 'skilldeck.exe',
    [string]$Description = 'SkillDeck unified skills catalog'
)
$ErrorActionPreference = 'Stop'

# Invoked by MSI deferred custom action with cwd = INSTALLDIR and impersonation enabled.
$installDir = $PSScriptRoot
$exePath = Join-Path $installDir $ExeName

$desktopDir = [Environment]::GetFolderPath('Desktop')
$programsDir = [Environment]::GetFolderPath('Programs')
$desktopLnk = Join-Path $desktopDir "$AppName.lnk"
$startMenuLnk = Join-Path $programsDir "$AppName.lnk"

$ws = New-Object -ComObject WScript.Shell

function Set-AppShortcut([string]$Path) {
    $s = $ws.CreateShortcut($Path)
    $s.TargetPath = $exePath
    $s.WorkingDirectory = $installDir
    $s.Description = $Description
    $s.IconLocation = "$exePath,0"
    $s.Save()
}

if ($Action -eq 'Install') {
    if (-not (Test-Path -LiteralPath $exePath)) { throw "target exe not found: $exePath" }
    New-Item -ItemType Directory -Force -Path $desktopDir, $programsDir | Out-Null
    Set-AppShortcut $desktopLnk
    Set-AppShortcut $startMenuLnk

    # Remove legacy public shortcuts only if they point to SkillDeck.
    $legacyDir = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\SkillDeck'
    $legacyPaths = @(
        (Join-Path $env:ProgramData 'Desktop\SkillDeck.lnk'),
        (Join-Path $legacyDir 'SkillDeck.lnk')
    )
    foreach ($p in $legacyPaths) {
        if (Test-Path -LiteralPath $p) {
            try {
                $existing = $ws.CreateShortcut($p)
                if ($existing.TargetPath -like '*\skilldeck.exe') {
                    Remove-Item -LiteralPath $p -Force -ErrorAction Stop
                }
            } catch { }
        }
    }
    if ((Test-Path -LiteralPath $legacyDir) -and -not (Get-ChildItem -LiteralPath $legacyDir -Force -ErrorAction SilentlyContinue)) {
        Remove-Item -LiteralPath $legacyDir -Force -ErrorAction SilentlyContinue
    }
} else {
    foreach ($p in @($desktopLnk, $startMenuLnk)) {
        if (Test-Path -LiteralPath $p) {
            try {
                $existing = $ws.CreateShortcut($p)
                if ($existing.TargetPath -eq $exePath -or $existing.TargetPath -like '*\skilldeck.exe') {
                    Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
                }
            } catch {
                Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
            }
        }
    }
}