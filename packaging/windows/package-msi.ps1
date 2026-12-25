[CmdletBinding()]
param(
    [string]$Name = "SkillDeck-0.1.0-windows-x64",
    [string]$CliName = "skilldeck-cli-windows-x64",
    [string]$ProfileDir = "target/release",
    [switch]$SmokeInstall
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
Set-Location $repoRoot

$cargoToml = Get-Content (Join-Path $repoRoot "Cargo.toml") -Raw
if ($cargoToml -notmatch '(?m)^version\s*=\s*"([^"]+)"') { throw "cannot read workspace version from Cargo.toml" }
$version = $Matches[1]
$msiVersion = ($version -split '-')[0]

$profilePath = if ([System.IO.Path]::IsPathRooted($ProfileDir)) { $ProfileDir } else { Join-Path $repoRoot $ProfileDir }
$guiExe = Join-Path $profilePath "skilldeck.exe"
$cliExe = Join-Path $profilePath "skills.exe"
foreach ($f in @($guiExe, $cliExe, (Join-Path $repoRoot "README.md"), (Join-Path $repoRoot "LICENSE"))) {
    if (-not (Test-Path -LiteralPath $f)) { throw "missing required file for packaging: $f" }
}

$distDir = Join-Path $repoRoot "dist"
New-Item -ItemType Directory -Force -Path $distDir | Out-Null

function Write-Sha256File([string]$FilePath) {
    $hash = (Get-FileHash $FilePath -Algorithm SHA256).Hash.ToLowerInvariant()
    $leaf = Split-Path $FilePath -Leaf
    "$hash  $leaf" | Set-Content -LiteralPath "$FilePath.sha256" -Encoding ascii
    Write-Host ("sha256 {0}: {1}" -f $leaf, $hash)
}

# 1. Portable full zip (GUI + CLI)
$portableStage = Join-Path $distDir "_portable-stage"
if (Test-Path -LiteralPath $portableStage) { Remove-Item -LiteralPath $portableStage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $portableStage | Out-Null
foreach ($src in @($guiExe, $cliExe, (Join-Path $repoRoot "README.md"), (Join-Path $repoRoot "LICENSE"))) {
    Copy-Item -LiteralPath $src -Destination $portableStage
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "install-shortcuts.ps1") -Destination $portableStage
$zipPath = Join-Path $distDir "$Name.zip"
if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
Compress-Archive -Path (Join-Path $portableStage "*") -DestinationPath $zipPath -CompressionLevel Optimal
Write-Sha256File $zipPath
Write-Host "Packaged portable zip: $zipPath"

# 2. Standalone CLI zip
$cliStage = Join-Path $distDir "_cli-stage"
if (Test-Path -LiteralPath $cliStage) { Remove-Item -LiteralPath $cliStage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $cliStage | Out-Null
Copy-Item -LiteralPath $cliExe -Destination $cliStage
Copy-Item -LiteralPath (Join-Path $repoRoot "README.md") -Destination $cliStage
Copy-Item -LiteralPath (Join-Path $repoRoot "LICENSE") -Destination $cliStage
$cliZipPath = Join-Path $distDir "$CliName.zip"
if (Test-Path -LiteralPath $cliZipPath) { Remove-Item -LiteralPath $cliZipPath -Force }
Compress-Archive -Path (Join-Path $cliStage "*") -DestinationPath $cliZipPath -CompressionLevel Optimal
Write-Sha256File $cliZipPath
Write-Host "Packaged CLI zip: $cliZipPath"

# 3. MSI via WiX 3.x candle / light
function Find-WixTool([string]$ToolName) {
    $cmd = Get-Command "$ToolName.exe" -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        "${env:ProgramFiles(x86)}\WiX Toolset v3.11\bin\$ToolName.exe",
        "${env:ProgramFiles(x86)}\WiX Toolset v3.14\bin\$ToolName.exe",
        "C:\Program Files (x86)\WiX Toolset v3.11\bin\$ToolName.exe",
        "C:\Program Files (x86)\WiX Toolset v3.14\bin\$ToolName.exe"
    )
    foreach ($p in $candidates) { if ($p -and (Test-Path -LiteralPath $p)) { return $p } }
    return $null
}

$candle = Find-WixTool "candle"
if (-not $candle) {
    Write-Host "WiX Toolset not found, installing via Chocolatey..."
    choco install wixtoolset --version=3.11.2 -y --no-progress
    if ($LASTEXITCODE -ne 0) { throw "choco install wixtoolset failed" }
    $candle = Find-WixTool "candle"
}
if (-not $candle) { throw "candle.exe not found" }
$light = Join-Path (Split-Path $candle -Parent) "light.exe"
if (-not (Test-Path -LiteralPath $light)) { throw "light.exe not found next to candle.exe" }
Write-Host "Using candle: $candle"

$stage = Join-Path $distDir "_msi-stage"
if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
New-Item -ItemType Directory -Force $stage | Out-Null
Copy-Item -LiteralPath $guiExe -Destination $stage
Copy-Item -LiteralPath $cliExe -Destination $stage
Copy-Item -LiteralPath (Join-Path $repoRoot "README.md") -Destination $stage
Copy-Item -LiteralPath (Join-Path $repoRoot "LICENSE") -Destination $stage
$scriptPath = Join-Path $PSScriptRoot "install-shortcuts.ps1"
Copy-Item -LiteralPath $scriptPath -Destination $stage

$buildDir = Join-Path $distDir "_msi-build"
if (Test-Path -LiteralPath $buildDir) { Remove-Item -LiteralPath $buildDir -Recurse -Force }
New-Item -ItemType Directory -Force $buildDir | Out-Null

$iconPath = Join-Path $repoRoot "apps\desktop\icons\icon.ico"
$mainWxs = Join-Path $PSScriptRoot "skilldeck.wxs"
$msiPath = Join-Path $distDir "$Name.msi"
if (Test-Path -LiteralPath $msiPath) { Remove-Item -LiteralPath $msiPath -Force }

& $candle -nologo -arch x64 `
    "-dProductVersion=$msiVersion" `
    "-dStageDir=$stage" `
    "-dScriptPath=$(Join-Path $stage 'install-shortcuts.ps1')" `
    "-dIconPath=$iconPath" `
    -out "$buildDir\" `
    $mainWxs
if ($LASTEXITCODE -ne 0) { throw "candle failed with exit code $LASTEXITCODE" }

& $light -nologo -ext WixUIExtension -pdbout (Join-Path $buildDir "$Name.wixpdb") -out $msiPath (Join-Path $buildDir "skilldeck.wixobj")
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $msiPath)) { throw "light failed with exit code $LASTEXITCODE" }

Write-Sha256File $msiPath
Write-Host "Packaged MSI: $msiPath"

function Find-SkillDeckProductCode {
    $paths = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    $items = Get-ItemProperty -Path $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq 'SkillDeck' }
    foreach ($it in $items) {
        if ($it.PSChildName -match '^\{[0-9A-Fa-f-]+\}$') { return $it.PSChildName }
        if ($it.UninstallString -match '\{[0-9A-Fa-f-]+\}') { return $Matches[0] }
    }
    return $null
}

function Assert-PostUninstallClean([string]$SmokeDir) {
    if (Test-Path -LiteralPath (Join-Path $SmokeDir "skilldeck.exe")) { throw "MSI smoke: skilldeck.exe still present after uninstall" }
    if (Test-Path -LiteralPath (Join-Path $SmokeDir "skills.exe")) { throw "MSI smoke: skills.exe still present after uninstall" }

    $ws = New-Object -ComObject WScript.Shell
    foreach ($lnk in @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'SkillDeck.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'SkillDeck.lnk'))) {
        if (Test-Path -LiteralPath $lnk) {
            $t = $ws.CreateShortcut($lnk).TargetPath
            if (-not $t -or $t -eq (Join-Path $SmokeDir "skilldeck.exe")) {
                throw "MSI smoke: shortcut still present after uninstall: $lnk"
            }
        }
    }

    $hkcuAfter = (Get-ItemProperty -Path 'HKCU:\Environment' -Name Path -ErrorAction Stop).Path
    if (($hkcuAfter -split ';' | ForEach-Object { $_.Trim().TrimEnd('\') }) -contains $SmokeDir.TrimEnd('\')) {
        throw "MSI smoke: HKCU PATH entry was not removed after uninstall: $hkcuAfter"
    }
}

if ($SmokeInstall) {
    $smokeDir = Join-Path $distDir "_msi-smoke-install"
    $smokeHome = Join-Path $distDir "_msi-smoke-home"
    if (Test-Path -LiteralPath $smokeDir) { Remove-Item -LiteralPath $smokeDir -Recurse -Force }
    if (Test-Path -LiteralPath $smokeHome) { Remove-Item -LiteralPath $smokeHome -Recurse -Force }
    $installLog = Join-Path $buildDir "msi-install.log"
    $uninstallLog = Join-Path $buildDir "msi-uninstall.log"

    Write-Host "Smoke: silent per-user MSI install..."
    $p = Start-Process -FilePath "msiexec.exe" -ArgumentList @("/i", "`"$msiPath`"", "/qn", "/norestart", "INSTALLDIR=`"$smokeDir`"", "/L*v", "`"$installLog`"") -Wait -PassThru
    if ($p.ExitCode -ne 0) {
        Get-Content $installLog -Tail 100 | ForEach-Object { Write-Host $_ }
        throw "MSI silent install failed with exit code $($p.ExitCode)"
    }

    try {
        foreach ($rel in @("skilldeck.exe", "skills.exe", "install-shortcuts.ps1", "README.md", "LICENSE")) {
            $fp = Join-Path $smokeDir $rel
            if (-not (Test-Path -LiteralPath $fp)) { throw "MSI smoke: missing installed file $fp" }
        }

        $installedCli = Join-Path $smokeDir "skills.exe"
        $installedGui = Join-Path $smokeDir "skilldeck.exe"

        $verOut = (& $installedCli --version | Out-String).Trim()
        Write-Host "MSI smoke CLI --version: $verOut"
        if ($LASTEXITCODE -ne 0 -or $verOut -notmatch [regex]::Escape($version)) { throw "MSI smoke: CLI version mismatch: $verOut" }

        $guiVer = (& $installedGui --version | Out-String).Trim()
        Write-Host "MSI smoke GUI --version: $guiVer"
        if ($guiVer -and $guiVer -notmatch [regex]::Escape($version)) { throw "MSI smoke: GUI version mismatch: $guiVer" }

        $env:SKILLDECK_NO_SEED = "1"
        $env:SKILLDECK_NO_AUTOSYNC = "1"
        $docRaw = (& $installedCli --home $smokeHome doctor --json | Out-String)
        $doc = $docRaw | ConvertFrom-Json
        if (-not $doc.ok) { throw "MSI smoke: isolated CLI doctor failed: $docRaw" }
        Write-Host "MSI smoke CLI doctor passed."

        $smokeJsonPath = Join-Path $buildDir "gui-smoke.json"
        $smokeProc = Start-Process -FilePath $installedGui -ArgumentList @("--smoke", "--smoke-out", "`"$smokeJsonPath`"") -Wait -PassThru
        if ($smokeProc.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $smokeJsonPath)) {
            throw "MSI smoke: GUI --smoke failed with exit code $($smokeProc.ExitCode)"
        }
        $guiSmoke = Get-Content $smokeJsonPath -Raw | ConvertFrom-Json
        Write-Host ("GUI smoke JSON: " + ($guiSmoke | ConvertTo-Json -Compress))
        if (-not $guiSmoke.ok -or $guiSmoke.published_skills -lt 2) { throw "MSI smoke: GUI smoke assertions failed" }

        $ws = New-Object -ComObject WScript.Shell
        $desktopLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'SkillDeck.lnk'
        $startMenuLnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'SkillDeck.lnk'
        foreach ($lnk in @($desktopLnk, $startMenuLnk)) {
            if (-not (Test-Path -LiteralPath $lnk)) { throw "MSI smoke: shortcut missing: $lnk" }
            $sc = $ws.CreateShortcut($lnk)
            Write-Host "MSI smoke shortcut $lnk -> $($sc.TargetPath)"
            if ($sc.TargetPath -ne $installedGui) { throw "MSI smoke: shortcut target mismatch: $($sc.TargetPath)" }
            if (-not $sc.IconLocation) { throw "MSI smoke: shortcut missing icon location: $lnk" }
        }

        $hkcuPath = (Get-ItemProperty -Path 'HKCU:\Environment' -Name Path -ErrorAction Stop).Path
        $pathEntries = $hkcuPath -split ';' | ForEach-Object { $_.Trim().TrimEnd('\') }
        if ($pathEntries -notcontains $smokeDir.TrimEnd('\')) {
            throw "MSI smoke: HKCU user PATH does not contain install dir. Current PATH: $hkcuPath"
        }
        Write-Host "MSI smoke HKCU user PATH contains install dir."
        if (-not ([System.Management.Automation.PSTypeName]'SmokeNative.Win32').Type) {
            Add-Type -Namespace SmokeNative -Name Win32 -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr h, uint msg, System.IntPtr w, System.IntPtr l); [DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);'
        }
        $liveHome = Join-Path $distDir "_msi-live-gui-home"
        if (Test-Path -LiteralPath $liveHome) { Remove-Item -LiteralPath $liveHome -Recurse -Force }
        New-Item -ItemType Directory -Force -Path $liveHome | Out-Null
        $liveStdOut = Join-Path $buildDir "live-gui-stdout.log"
        $liveStdErr = Join-Path $buildDir "live-gui-stderr.log"
        # Launch through a fresh powershell child so we control its environment without mutating parent env permanently.
        $savedNoAuto = $env:SKILLDECK_NO_AUTOSYNC
        $savedNoSeed = $env:SKILLDECK_NO_SEED
        $savedHome = $env:SKILLDECK_HOME
        try {
            Remove-Item Env:SKILLDECK_NO_AUTOSYNC -ErrorAction SilentlyContinue
            Remove-Item Env:SKILLDECK_NO_SEED -ErrorAction SilentlyContinue
            $env:SKILLDECK_HOME = $liveHome
            $liveGui = Start-Process -FilePath $installedGui -WorkingDirectory $smokeDir -RedirectStandardOutput $liveStdOut -RedirectStandardError $liveStdErr -PassThru
        } finally {
            if ($null -ne $savedNoAuto) { $env:SKILLDECK_NO_AUTOSYNC = $savedNoAuto }
            if ($null -ne $savedNoSeed) { $env:SKILLDECK_NO_SEED = $savedNoSeed }
            if ($null -ne $savedHome) { $env:SKILLDECK_HOME = $savedHome } else { Remove-Item Env:SKILLDECK_HOME -ErrorAction SilentlyContinue }
        }
        $deadlineW = (Get-Date).AddSeconds(20)
        while ((Get-Date) -lt $deadlineW) {
            $liveGui.Refresh()
            if ($liveGui.HasExited) { break }
            if ($liveGui.MainWindowHandle -ne [IntPtr]::Zero -and $liveGui.MainWindowTitle) { break }
            Start-Sleep -Milliseconds 300
        }
        Start-Sleep -Seconds 10
        $liveGui.Refresh()
        if ($liveGui.HasExited) {
            if (Test-Path -LiteralPath $liveStdErr) { Get-Content $liveStdErr -Tail 60 | ForEach-Object { Write-Host $_ } }
            throw "MSI smoke: GUI window exited prematurely during normal launch (flash-close regression). ExitCode=$($liveGui.ExitCode)"
        }
        if ($liveGui.MainWindowHandle -eq [IntPtr]::Zero) {
            [SmokeNative.Win32]::PostMessage($liveGui.Handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
            throw "MSI smoke: GUI main window handle not created within timeout"
        }
        $winVis = [SmokeNative.Win32]::IsWindowVisible($liveGui.MainWindowHandle)
        Write-Host "MSI smoke live GUI window alive > 10s: title='$($liveGui.MainWindowTitle)', handle=$($liveGui.MainWindowHandle), visible=$winVis"
        if (-not $winVis) {
            [SmokeNative.Win32]::PostMessage($liveGui.MainWindowHandle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
            throw "MSI smoke: GUI window is not visible"
        }
        [SmokeNative.Win32]::PostMessage($liveGui.MainWindowHandle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
        if (-not $liveGui.WaitForExit(15000)) {
            Stop-Process -Id $liveGui.Id -Force -ErrorAction SilentlyContinue
            throw "MSI smoke: GUI process did not exit cleanly after WM_CLOSE"
        }
        Write-Host "MSI smoke live GUI window closed cleanly via WM_CLOSE (exit code $($liveGui.ExitCode))."


        $guiProcs = Get-Process -Name "skilldeck" -ErrorAction SilentlyContinue
        if ($guiProcs) { throw "MSI smoke: GUI process should not be running after --smoke self-check" }

        $zipExtractDir = Join-Path $buildDir "zip-verify"
        Expand-Archive -Path $zipPath -DestinationPath $zipExtractDir -Force
        $zipCliVer = (& (Join-Path $zipExtractDir "skills.exe") --version | Out-String).Trim()
        if ($zipCliVer -notmatch [regex]::Escape($version)) { throw "MSI smoke: portable zip skills.exe --version failed: $zipCliVer" }
        Write-Host "Portable zip verification passed: $zipCliVer"
    } finally {
        Write-Host "Smoke: silent uninstall MSI..."
        $productCode = $null
        if (Test-Path -LiteralPath $installLog) {
            $m = Select-String -Path $installLog -Pattern 'Product:\s*(\{[0-9A-Fa-f-]+\})' | Select-Object -First 1
            if ($m -and $m.Matches.Count -gt 0) { $productCode = $m.Matches[0].Groups[1].Value }
        }
        if (-not $productCode) { $productCode = Find-SkillDeckProductCode }
        $targetArg = if ($productCode) { $productCode } else { $msiPath }
        Write-Host "Uninstall target: $targetArg"
        $u = Start-Process -FilePath "msiexec.exe" -ArgumentList @("/x", "`"$targetArg`"", "/qn", "/norestart", "REMOVE=ALL", "INSTALLDIR=`"$smokeDir`"", "/L*v", "`"$uninstallLog`"") -Wait -PassThru
        if (Test-Path -LiteralPath $uninstallLog) {
            Select-String -Path $uninstallLog -Pattern 'Command Line:' | Select-Object -First 2 | ForEach-Object { Write-Host $_.Line }
        }
        if ($u.ExitCode -ne 0) {
            Get-Content $uninstallLog -Tail 120 | ForEach-Object { Write-Host $_ }
            throw "MSI silent uninstall failed with exit code $($u.ExitCode)"
        }
    }

    Start-Sleep -Milliseconds 500
    try {
        Assert-PostUninstallClean $smokeDir
    } catch {
        Write-Host "----- post-uninstall assertion failed -----"
        Write-Host $_.Exception.Message
        Write-Host "----- msi-uninstall.log relevant lines -----"
        if (Test-Path -LiteralPath $uninstallLog) {
            $lines = Get-Content $uninstallLog
            $interesting = $lines | Where-Object { $_ -match 'RemoveFiles|RemoveFolder|Return value|MainEngineThread|Product:|INSTALLDIR|error|Error' }
            $interesting | Select-Object -Last 90 | ForEach-Object { Write-Host $_ }
            Write-Host "----- msi-uninstall.log last 40 lines -----"
            $lines | Select-Object -Last 40 | ForEach-Object { Write-Host $_ }
        }
        Write-Host "----- remaining files in smoke dir -----"
        if (Test-Path -LiteralPath $smokeDir) {
            Get-ChildItem -Recurse -Force -LiteralPath $smokeDir | Select-Object -First 50 FullName | ForEach-Object { Write-Host $_.FullName }
        }
        throw
    }

    Write-Host "ALL MSI SMOKE CHECKS PASSED: silent install/uninstall, CLI version, CLI doctor, GUI smoke, personal Desktop & Start Menu shortcuts, HKCU PATH."
}
