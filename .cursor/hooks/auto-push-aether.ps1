# Requires PowerShell 5. Cursor stop/subagentStop wrapper for auto-push-aether.mjs.
# Do not print anything except the Node script's stdout JSON.

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"

try {
  [Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
} catch {}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $scriptDir "..\.."))
$mjs = Join-Path $scriptDir "auto-push-aether.mjs"

function Find-NodeExe {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  $candidates = @(
    (Join-Path $env:ProgramFiles "nodejs\node.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "nodejs\node.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\nodejs\node.exe")
  )
  foreach ($p in $candidates) {
    if ($p -and (Test-Path -LiteralPath $p)) { return $p }
  }
  return $null
}

function Write-HookJson([string]$json) {
  [Console]::Out.WriteLine($json)
  [Console]::Out.Flush()
}

if (-not (Test-Path -LiteralPath $mjs)) {
  Write-HookJson '{"followup_message":"Auto-push hook script is missing: .cursor/hooks/auto-push-aether.mjs"}'
  exit 0
}

$node = Find-NodeExe
if (-not $node) {
  Write-HookJson '{"followup_message":"Auto-push hook needs Node.js on PATH. Install Node, then allow git push once."}'
  exit 0
}

$stdinText = ""
try {
  $stdinText = [Console]::In.ReadToEnd()
} catch {
  $stdinText = ""
}

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $node
$psi.Arguments = '"' + $mjs + '"'
$psi.WorkingDirectory = $repoRoot
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true
$psi.StandardOutputEncoding = New-Object System.Text.UTF8Encoding $false
$psi.StandardErrorEncoding = New-Object System.Text.UTF8Encoding $false

try {
  $proc = [System.Diagnostics.Process]::Start($psi)
} catch {
  Write-HookJson '{"followup_message":"Auto-push hook failed to start Node.js."}'
  exit 0
}

try {
  $proc.StandardInput.Write($stdinText)
  $proc.StandardInput.Close()
} catch {}

$stdout = $proc.StandardOutput.ReadToEnd()
$stderr = $proc.StandardError.ReadToEnd()
$exited = $proc.WaitForExit(110000)
if (-not $exited) {
  try { $proc.Kill() } catch {}
  Write-HookJson '{}'
  exit 0
}

if ($stderr) {
  [Console]::Error.Write($stderr)
}

$stdout = $stdout.Trim()
if (-not $stdout) {
  Write-HookJson '{}'
  exit 0
}

[Console]::Out.WriteLine($stdout)
[Console]::Out.Flush()
exit 0
