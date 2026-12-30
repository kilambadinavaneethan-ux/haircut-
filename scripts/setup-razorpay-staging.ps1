<#
.SYNOPSIS
  Securely configures Razorpay Test Mode credentials exclusively in the
  Trimmly STAGING Supabase project (xqkpasezsdcjezwojpbc).

.DESCRIPTION
  - Privately prompts for RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (hidden input).
  - Strictly rejects live keys (rzp_live_*) and malformed values.
  - Verifies exact staging project ref (xqkpasezsdcjezwojpbc) and blocks production (wdmnmkhtavqgfgcnxpdd).
  - Generates a fresh cryptographically secure random RAZORPAY_WEBHOOK_SECRET locally.
  - Copies the generated webhook secret to clipboard on request (never prints secrets to stdout).
  - Requires explicit typed confirmation before setting Supabase Edge Function secrets.
  - Cleans up temporary buffers and variables in finally block.
#>

[CmdletBinding()]
param(
  [switch]$IncludeSeparateWebhookSecrets,
  [switch]$IncludeJobSecret
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ExpectedStagingRef = 'xqkpasezsdcjezwojpbc'
$ForbiddenProductionRef = 'wdmnmkhtavqgfgcnxpdd'

function ConvertFrom-SecureStringToPlainText {
  param([Parameter(Mandatory)][Security.SecureString]$SecureValue)
  $ptr = [IntPtr]::Zero
  try {
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  } finally {
    if ($ptr -ne [IntPtr]::Zero) {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
  }
}

function New-RandomHexSecret {
  param([int]$ByteCount = 32)
  $bytes = New-Object byte[] $ByteCount
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
    return ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
  } finally {
    [Array]::Clear($bytes, 0, $bytes.Length)
    $rng.Dispose()
  }
}

$keyIdSec = $null
$keySecretSec = $null
$keyId = $null
$keySecret = $null
$webhookSecret = $null
$checkoutWebhookSecret = $null
$walletWebhookSecret = $null
$jobSecret = $null
$tempEnvPath = $null

try {
  Write-Host ''
  Write-Host '=== Trimmly Razorpay STAGING Secret Setup ===' -ForegroundColor Yellow
  Write-Host "Allowed Target : STAGING ($ExpectedStagingRef)" -ForegroundColor Cyan
  Write-Host "Protected Prod : $ForbiddenProductionRef (BLOCKED)" -ForegroundColor Red
  Write-Host 'NOTE: Never paste a previously exposed secret. Rotate it in Razorpay first.' -ForegroundColor Yellow
  Write-Host ''

  # 1. Verify linked Supabase CLI project reference
  $projectRefPath = Join-Path $PSScriptRoot '..\supabase\.temp\project-ref'
  if (-not (Test-Path $projectRefPath)) {
    throw "No linked Supabase project found. Run: npx supabase link --project-ref $ExpectedStagingRef"
  }
  $linkedRef = (Get-Content $projectRefPath -Raw).Trim()
  if ($linkedRef -eq $ForbiddenProductionRef) {
    throw "SAFETY ABORT: Linked project is PRODUCTION ($ForbiddenProductionRef)."
  }
  if ($linkedRef -ne $ExpectedStagingRef) {
    throw "SAFETY ABORT: Expected linked project $ExpectedStagingRef, found '$linkedRef'."
  }

  # 2. Privately prompt for Razorpay Test Mode credentials
  $keyIdSec = Read-Host -Prompt 'Enter Razorpay Test KEY_ID (rzp_test_*, input hidden)' -AsSecureString
  $keyId = (ConvertFrom-SecureStringToPlainText -SecureValue $keyIdSec).Trim('"', "'", ' ', "`t", "`r", "`n")

  if ($keyId -match '^rzp_live_') {
    throw 'SAFETY ABORT: Live payment keys (rzp_live_*) are strictly forbidden in staging.'
  }
  if ($keyId -notmatch '^rzp_test_[A-Za-z0-9]{10,}$') {
    throw 'Invalid RAZORPAY_KEY_ID format. Must start with rzp_test_.'
  }

  $keySecretSec = Read-Host -Prompt 'Enter rotated Razorpay Test KEY_SECRET (input hidden)' -AsSecureString
  $keySecret = (ConvertFrom-SecureStringToPlainText -SecureValue $keySecretSec).Trim('"', "'", ' ', "`t", "`r", "`n")
  if ($keySecret.Length -lt 16) {
    throw 'Invalid RAZORPAY_KEY_SECRET length. Ensure you copied the full rotated Test Key Secret.'
  }

  # 3. Generate cryptographically secure random webhook secret(s)
  $webhookSecret = New-RandomHexSecret -ByteCount 32
  if ($IncludeSeparateWebhookSecrets) {
    $checkoutWebhookSecret = New-RandomHexSecret -ByteCount 32
    $walletWebhookSecret = New-RandomHexSecret -ByteCount 32
  }
  if ($IncludeJobSecret) {
    $jobSecret = New-RandomHexSecret -ByteCount 32
  }

  Write-Host ''
  Write-Host 'Validation PASSED:' -ForegroundColor Green
  Write-Host '  - Target project ref : xqkpasezsdcjezwojpbc (staging)'
  Write-Host '  - Key ID prefix      : rzp_test_* (verified)'
  Write-Host '  - Key Secret length  : valid (hidden)'
  Write-Host '  - Webhook Secret     : generated locally (64-hex cryptographically random, hidden)'
  if ($IncludeSeparateWebhookSecrets) {
    Write-Host '  - Separate Secrets   : checkout & wallet secrets generated (hidden)'
  }
  if ($IncludeJobSecret) {
    Write-Host '  - Job Secret         : generated locally (hidden)'
  }
  Write-Host ''

  # 4. Require explicit typed confirmation before touching remote staging secrets
  $confirm = Read-Host -Prompt 'Type exactly "SET STAGING RAZORPAY SECRETS" to upload to staging'
  if ($confirm -cne 'SET STAGING RAZORPAY SECRETS') {
    Write-Host 'Cancelled. No remote secrets were modified.' -ForegroundColor Yellow
    return
  }

  # Write secrets to an ephemeral local env file so values are never exposed on the command line
  $envLines = @(
    'APP_ENV=staging',
    "RAZORPAY_KEY_ID=$keyId",
    "RAZORPAY_KEY_SECRET=$keySecret",
    "RAZORPAY_WEBHOOK_SECRET=$webhookSecret"
  )
  if ($IncludeSeparateWebhookSecrets) {
    $envLines += "RAZORPAY_CHECKOUT_WEBHOOK_SECRET=$checkoutWebhookSecret"
    $envLines += "RAZORPAY_WALLET_WEBHOOK_SECRET=$walletWebhookSecret"
  }
  if ($IncludeJobSecret) {
    $envLines += "QUICKCUT_JOB_SECRET=$jobSecret"
  }

  $tempEnvPath = Join-Path ([IO.Path]::GetTempPath()) ("trimly-rzp-staging-" + [Guid]::NewGuid().ToString('N') + '.env')
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [IO.File]::WriteAllLines($tempEnvPath, $envLines, $utf8NoBom)
  $envLines = $null

  $npxArgs = @(
    'supabase', 'secrets', 'set',
    '--project-ref', $ExpectedStagingRef,
    '--env-file', $tempEnvPath
  )

  & npx @npxArgs
  $exitCode = $LASTEXITCODE
  if ($exitCode -ne 0) {
    throw "supabase secrets set failed with exit code $exitCode."
  }

  Write-Host ''
  Write-Host 'SUCCESS: Staging Razorpay secrets configured in xqkpasezsdcjezwojpbc.' -ForegroundColor Green
  Write-Host 'Staging Webhook URLs to configure in Razorpay Dashboard (Test Mode):' -ForegroundColor Cyan
  Write-Host '  Checkout : https://xqkpasezsdcjezwojpbc.supabase.co/functions/v1/checkout'
  Write-Host '  Wallet   : https://xqkpasezsdcjezwojpbc.supabase.co/functions/v1/wallet-topup'
  Write-Host ''

  # 5. Safely copy webhook secret to clipboard without echoing to terminal logs
  $copyChoice = Read-Host -Prompt 'Copy RAZORPAY_WEBHOOK_SECRET to Windows clipboard now? (yes/no)'
  if ($copyChoice -eq 'yes') {
    if (Get-Command Set-Clipboard -ErrorAction SilentlyContinue) {
      Set-Clipboard -Value $webhookSecret
      Write-Host 'RAZORPAY_WEBHOOK_SECRET copied to clipboard. Paste it into Razorpay Dashboard -> Webhooks -> Secret.' -ForegroundColor Green
      Write-Host 'TIP: Copy something else afterward to clear your clipboard.' -ForegroundColor Yellow
    } else {
      Write-Host 'Set-Clipboard unavailable in this host. Run with clipboard support in Windows PowerShell.' -ForegroundColor Yellow
    }
  }
  if ($IncludeSeparateWebhookSecrets) {
    $copyCheckout = Read-Host -Prompt 'Copy RAZORPAY_CHECKOUT_WEBHOOK_SECRET to clipboard? (yes/no)'
    if ($copyCheckout -eq 'yes' -and (Get-Command Set-Clipboard -ErrorAction SilentlyContinue)) {
      Set-Clipboard -Value $checkoutWebhookSecret
      Read-Host -Prompt 'Press Enter after pasting Checkout secret into Razorpay Dashboard' | Out-Null
    }
    $copyWallet = Read-Host -Prompt 'Copy RAZORPAY_WALLET_WEBHOOK_SECRET to clipboard? (yes/no)'
    if ($copyWallet -eq 'yes' -and (Get-Command Set-Clipboard -ErrorAction SilentlyContinue)) {
      Set-Clipboard -Value $walletWebhookSecret
      Read-Host -Prompt 'Press Enter after pasting Wallet secret into Razorpay Dashboard' | Out-Null
    }
  }
} finally {
  # Overwrite and remove temporary env file if it was created
  if ($tempEnvPath -and (Test-Path -LiteralPath $tempEnvPath)) {
    try {
      [IO.File]::WriteAllText($tempEnvPath, '')
    } catch {
      # Best-effort wipe before delete
    }
    Remove-Item -LiteralPath $tempEnvPath -Force -ErrorAction SilentlyContinue
  }
  # Clear all sensitive references from memory
  $tempEnvPath = $null
  $keyId = $null
  $keySecret = $null
  $webhookSecret = $null
  $checkoutWebhookSecret = $null
  $walletWebhookSecret = $null
  $jobSecret = $null
  if ($keyIdSec) { $keyIdSec.Dispose() }
  if ($keySecretSec) { $keySecretSec.Dispose() }
  [GC]::Collect()
}
