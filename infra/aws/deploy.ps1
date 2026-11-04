#Requires -Version 5.1
<#
.SYNOPSIS
  Deploys haat's AWS infrastructure (ADR-014), in order:
    1. <prefix>-media-cert  us-east-1   ACM certificate for the media domain
    2. <prefix>-replica     ap-south-1  Mumbai replica buckets, backup KMS key + vault
    3. <prefix>-main        eu-west-2   VPC, RDS, S3, CloudFront, IAM user, budget

.DESCRIPTION
  Settings come from infra/aws/params.local.json (gitignored; copy
  params.example.json). Stops at the first failure and shows why.

  Safe to re-run. Each stack is created or updated, and unchanged stacks are
  left alone. A certificate still waiting for its DNS record is picked up
  where it was left.

  Prints the stack outputs at the end. It never reads a secret value, so
  nothing secret is printed.

.PARAMETER ParamsFile
  Settings file. Defaults to params.local.json next to this script.

.PARAMETER Yes
  Skip the "type DEPLOY" confirmation.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\infra\aws\deploy.ps1
#>
[CmdletBinding()]
param(
  [string]$ParamsFile = '',
  [switch]$Yes
)

Set-StrictMode -Version 2.0
# $PSScriptRoot can be empty in Windows PowerShell 5.1 when the script is
# launched from another host, so fall back to the invocation path.
$ScriptDir = $PSScriptRoot
if (-not $ScriptDir) { $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path }
if (-not $ParamsFile) { $ParamsFile = Join-Path $ScriptDir 'params.local.json' }
$ErrorActionPreference = 'Stop'
# AWS CLI v2 pipes long output through a pager; never in a script.
$env:AWS_PAGER = ''

$CertRegion = 'us-east-1'     # CloudFront only takes certificates from here
$ReplicaRegion = 'ap-south-1' # Mumbai copies (ADR-014)
$MainRegion = 'eu-west-2'     # London primary (ADR-014)

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------

if (-not (Test-Path -LiteralPath $ParamsFile)) {
  Write-Host "Missing $ParamsFile" -ForegroundColor Red
  Write-Host 'Copy infra\aws\params.example.json to infra\aws\params.local.json and fill it in.'
  exit 1
}
if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
  Write-Host 'The AWS CLI (aws) is not on PATH. Install AWS CLI v2, open a new window, and re-run.' -ForegroundColor Red
  exit 1
}

$Config = Get-Content -LiteralPath $ParamsFile -Raw | ConvertFrom-Json

function Get-Setting([string]$Name, $Default) {
  $prop = $Config.PSObject.Properties[$Name]
  if ($null -eq $prop -or $null -eq $prop.Value -or "$($prop.Value)" -eq '') { return $Default }
  return $prop.Value
}

function Test-Truthy($Value) {
  if ($Value -is [bool]) { return $Value }
  return ("$Value".Trim().ToLowerInvariant() -in @('true', '1', 'yes'))
}

function ConvertTo-CfnBool([bool]$Value) {
  if ($Value) { return 'true' }
  return 'false'
}

$AwsProfile = [string](Get-Setting 'awsProfile' 'haat')
$Prefix = [string](Get-Setting 'namePrefix' 'haat')
$DnsZone = [string](Get-Setting 'dnsZone' 'haatglobal.com')
$MediaDomain = [string](Get-Setting 'mediaDomainName' "media.$DnsZone")
$UseCustomDomain = Test-Truthy (Get-Setting 'useCustomDomain' $true)
$CorsOrigins = (@(Get-Setting 'corsAllowedOrigins' @('https://haatglobal.com', 'https://www.haatglobal.com', 'https://*.vercel.app')) |
    ForEach-Object { "$_".Split(',') } | ForEach-Object { $_.Trim() } | Where-Object { $_ }) -join ','
$DbClass = [string](Get-Setting 'dbInstanceClass' 'db.t4g.small')
$DbVersion = [string](Get-Setting 'dbEngineVersion' '17.6')
$DbMultiAz = Test-Truthy (Get-Setting 'dbMultiAZ' $true)
$DbProtect = Test-Truthy (Get-Setting 'dbDeletionProtection' $true)
$DbInsights = Test-Truthy (Get-Setting 'dbPerformanceInsights' $true)
# Daily database copy in India (ADR-014). auto = RDS backup replication when
# RDS supports London to Mumbai, an AWS Backup snapshot copy otherwise.
$IndiaBackup = ([string](Get-Setting 'indiaBackup' '')).Trim().ToLowerInvariant()
if (-not $IndiaBackup) {
  # Older settings files: "backupReplication": false switched the copy off.
  $IndiaBackup = 'auto'
  if (-not (Test-Truthy (Get-Setting 'backupReplication' $true))) { $IndiaBackup = 'off' }
}
if ($IndiaBackup -notin @('auto', 'rds-replication', 'aws-backup', 'off')) {
  Write-Host "indiaBackup in $ParamsFile must be auto, rds-replication, aws-backup or off." -ForegroundColor Red
  exit 1
}
# Set by the preflight: redacted, or off when RDS cannot drop bind values.
$SlowQueryLog = 'redacted'
$BudgetEmail = [string](Get-Setting 'budgetEmail' '')
$BudgetUsd = [string](Get-Setting 'monthlyBudgetUsd' 100)

$CertStack = "$Prefix-media-cert"
$ReplicaStack = "$Prefix-replica"
$MainStack = "$Prefix-main"
$StackTags = @("Project=$Prefix", 'ManagedBy=cloudformation')

if ($BudgetEmail -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$' -or $BudgetEmail -like '*@example.com') {
  Write-Host "Set budgetEmail in $ParamsFile to the address that should get cost alerts." -ForegroundColor Red
  exit 1
}

# Stack being worked on, so a failure can show that stack's events.
$script:ActiveStack = $null

# ---------------------------------------------------------------------------
# AWS CLI helpers. Arguments go in as arrays, so nothing is re-parsed by the
# shell. Native stderr must not become a terminating error in Windows
# PowerShell 5.1, so each call runs with ErrorActionPreference = Continue and
# is judged by its exit code instead.
# ---------------------------------------------------------------------------

# Returns stdout as one trimmed string. Throws on failure, or returns $null
# with -AllowFailure. -Quiet hides stderr for probes expected to fail.
function Invoke-Aws {
  param([string[]]$Arguments, [switch]$AllowFailure, [switch]$Quiet)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    if ($Quiet) {
      $out = & aws @Arguments --profile $AwsProfile 2>$null
    } else {
      $out = & aws @Arguments --profile $AwsProfile
    }
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
  if ($code -ne 0) {
    if ($AllowFailure) { return $null }
    throw "aws $($Arguments[0]) $($Arguments[1]) failed (exit code $code)."
  }
  return ($out | Out-String).Trim()
}

# Streams output to the console. Throws on failure, or returns $false with
# -AllowFailure ($true on success).
function Invoke-AwsLive {
  param([string[]]$Arguments, [switch]$AllowFailure)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & aws @Arguments --profile $AwsProfile | Out-Host
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
  if ($AllowFailure) { return ($code -eq 0) }
  if ($code -ne 0) { throw "aws $($Arguments[0]) $($Arguments[1]) failed (exit code $code)." }
}

function Get-StackStatus([string]$Region, [string]$StackName) {
  $status = Invoke-Aws -Quiet -AllowFailure -Arguments @(
    'cloudformation', 'describe-stacks', '--region', $Region, '--stack-name', $StackName,
    '--query', 'Stacks[0].StackStatus', '--output', 'text')
  if ([string]::IsNullOrWhiteSpace($status)) { return $null }
  return $status
}

function Get-StackOutputs([string]$Region, [string]$StackName) {
  $json = Invoke-Aws -Arguments @(
    'cloudformation', 'describe-stacks', '--region', $Region, '--stack-name', $StackName,
    '--query', 'Stacks[0].Outputs', '--output', 'json')
  $outputs = @{}
  if ($json -and $json -ne 'null') {
    # Windows PowerShell's ConvertFrom-Json emits a JSON array as ONE object,
    # so it is assigned first; foreach then walks its elements.
    $parsed = $json | ConvertFrom-Json
    foreach ($o in $parsed) { $outputs[$o.OutputKey] = $o.OutputValue }
  }
  return $outputs
}

function Show-StackFailures([string]$Region, [string]$StackName) {
  $events = Invoke-Aws -Quiet -AllowFailure -Arguments @(
    'cloudformation', 'describe-stack-events', '--region', $Region, '--stack-name', $StackName,
    '--max-items', '50',
    '--query', "StackEvents[?ends_with(ResourceStatus, 'FAILED')].[LogicalResourceId, ResourceStatusReason]",
    '--output', 'text')
  if ($events) {
    Write-Host ''
    Write-Host "Why $StackName failed (newest first):" -ForegroundColor Yellow
    Write-Host $events
  }
}

function Show-StackOutputs([string]$Region, [string]$StackName) {
  Write-Host ''
  Write-Host "$StackName ($Region)" -ForegroundColor Cyan
  Invoke-AwsLive -Arguments @(
    'cloudformation', 'describe-stacks', '--region', $Region, '--stack-name', $StackName,
    '--query', 'Stacks[0].Outputs[].[OutputKey, OutputValue]', '--output', 'table')
}

# Stops on states an update cannot start from. A missing stack, or one left
# in REVIEW_IN_PROGRESS by a failed first change set, is a fresh create.
function Assert-StackReady([string]$Region, [string]$StackName, $Status) {
  if ($null -eq $Status -or $Status -eq 'REVIEW_IN_PROGRESS') { return }
  if ($Status -eq 'ROLLBACK_COMPLETE') {
    Show-StackFailures $Region $StackName
    throw ("$StackName failed on its first create and was rolled back. Fix the cause above, delete the empty stack " +
      "(aws cloudformation delete-stack --profile $AwsProfile --region $Region --stack-name $StackName), then re-run.")
  }
  if ($Status -like '*_IN_PROGRESS') {
    throw "$StackName is busy ($Status). Wait for it to finish, then re-run."
  }
  if ($Status -like '*FAILED') {
    Show-StackFailures $Region $StackName
    throw "$StackName is in $Status. Resolve it in the CloudFormation console ($Region) before re-running."
  }
}

function Deploy-Stack([string]$Region, [string]$StackName, [string]$Template, [string[]]$Overrides) {
  $script:ActiveStack = @{ Region = $Region; Name = $StackName }
  $cli = @(
    'cloudformation', 'deploy', '--region', $Region, '--stack-name', $StackName,
    '--template-file', (Join-Path $ScriptDir $Template),
    '--capabilities', 'CAPABILITY_NAMED_IAM',
    '--no-fail-on-empty-changeset',
    '--tags') + $StackTags
  if ($Overrides -and $Overrides.Count -gt 0) {
    $cli += '--parameter-overrides'
    $cli += $Overrides
  }
  Write-Host ''
  Write-Host "==> $StackName ($Region)" -ForegroundColor Cyan
  Invoke-AwsLive -Arguments $cli
  $script:ActiveStack = $null
}

function Get-HostPart([string]$Name) {
  $name = $Name.TrimEnd('.')
  $suffix = ".$DnsZone"
  if ($name.EndsWith($suffix, [System.StringComparison]::OrdinalIgnoreCase)) {
    return $name.Substring(0, $name.Length - $suffix.Length)
  }
  return $name
}

# ---------------------------------------------------------------------------
# Steps
# ---------------------------------------------------------------------------

function Test-Preflight {
  Write-Host '==> Preflight' -ForegroundColor Cyan
  $identity = Invoke-Aws -Arguments @('sts', 'get-caller-identity', '--query', '[Account, Arn]', '--output', 'text')
  Write-Host "  Signed in as: $identity"

  # RDS retires old minor versions; a version it no longer offers fails the
  # create half an hour in, so check first.
  if ($DbVersion -match '\.') {
    $major = $DbVersion.Split('.')[0]
    $available = Invoke-Aws -Arguments @(
      'rds', 'describe-db-engine-versions', '--region', $MainRegion, '--engine', 'postgres',
      '--query', "DBEngineVersions[?starts_with(EngineVersion, '$major.')].EngineVersion", '--output', 'text')
    $versions = @($available -split '\s+' | Where-Object { $_ })
    if ($versions -notcontains $DbVersion) {
      throw ("RDS in $MainRegion does not offer PostgreSQL $DbVersion. Offered: $($versions -join ', '). " +
        'Set dbEngineVersion in params.local.json to the newest of these and re-run.')
    }
    # Everything the database needs from one option, so a mismatch stops
    # here instead of rolling the whole stack back at the very end.
    $needs = "StorageType=='gp3'"
    $what = 'gp3 storage'
    if ($DbMultiAz) { $needs += ' && MultiAZCapable'; $what += ', Multi-AZ' }
    if ($DbInsights) { $needs += ' && SupportsPerformanceInsights'; $what += ', Performance Insights' }
    $orderable = Invoke-Aws -Arguments @(
      'rds', 'describe-orderable-db-instance-options', '--region', $MainRegion, '--engine', 'postgres',
      '--engine-version', $DbVersion, '--db-instance-class', $DbClass,
      '--query', "length(OrderableDBInstanceOptions[?$needs])", '--output', 'text')
    if ($orderable -eq '0') {
      throw ("RDS in $MainRegion cannot run PostgreSQL $DbVersion on $DbClass with $what. Pick another " +
        'dbInstanceClass, or set dbPerformanceInsights to false.')
    }
  }
  Write-Host "  PostgreSQL $DbVersion on $DbClass is available in $MainRegion."

  # Slow statements are logged only when their bind values can be cut out.
  $redactable = Invoke-Aws -AllowFailure -Arguments @(
    'rds', 'describe-engine-default-parameters', '--region', $MainRegion, '--db-parameter-group-family', 'postgres17',
    '--query', ("length(EngineDefaults.Parameters[?(ParameterName=='log_parameter_max_length' || " +
      "ParameterName=='log_parameter_max_length_on_error') && IsModifiable])"),
    '--output', 'text')
  if ($redactable -eq '2') {
    $script:SlowQueryLog = 'redacted'
    Write-Host '  Slow statements will be logged without their bind values.'
  } else {
    $script:SlowQueryLog = 'off'
    $why = "RDS does not let log_parameter_max_length be set (got '$redactable')"
    if ($null -eq $redactable) { $why = 'Could not check whether RDS lets log_parameter_max_length be set' }
    Write-Warning "$why, so slow statements will not be logged: they would carry session tokens and password hashes."
  }

  if ($IndiaBackup -in @('auto', 'rds-replication')) {
    $supported = Invoke-Aws -AllowFailure -Arguments @(
      'rds', 'describe-source-regions', '--region', $ReplicaRegion, '--region-name', $MainRegion,
      '--query', 'SourceRegions[0].SupportsDBInstanceAutomatedBackupsReplication', '--output', 'text')
    if ($supported -eq 'True') {
      $script:IndiaBackup = 'rds-replication'
      Write-Host "  RDS can replicate automated backups from $MainRegion to $ReplicaRegion."
    } elseif ($null -eq $supported) {
      throw ("Could not ask RDS whether it can replicate backups from $MainRegion to $ReplicaRegion. Re-run, or " +
        'set indiaBackup to "aws-backup" in params.local.json to copy through AWS Backup instead.')
    } elseif ($IndiaBackup -eq 'rds-replication') {
      throw ("RDS cannot replicate automated backups from $MainRegion to $ReplicaRegion (got '$supported'). Set " +
        'indiaBackup to "auto" or "aws-backup" in params.local.json.')
    } else {
      $script:IndiaBackup = 'aws-backup'
      Write-Warning ("RDS cannot replicate automated backups from $MainRegion to $ReplicaRegion (got '$supported'). " +
        "The daily India copy will be an AWS Backup snapshot copy to $ReplicaRegion instead.")
    }
  }
  if ($IndiaBackup -eq 'off') {
    Write-Warning 'indiaBackup is off: no daily database copy will be kept in India (ADR-014).'
  } else {
    Write-Host "  Daily database copy to ${ReplicaRegion}: $($script:IndiaBackup)."
  }
}

function Confirm-Plan {
  Write-Host ''
  Write-Host 'This creates or updates (billable resources, see the README cost table):' -ForegroundColor Yellow
  if ($UseCustomDomain) { Write-Host "  $CertStack  in $CertRegion  - certificate for $MediaDomain" }
  Write-Host "  $ReplicaStack     in $ReplicaRegion - replica buckets, backup KMS key"
  Write-Host "  $MainStack        in $MainRegion  - RDS $DbClass (Multi-AZ: $DbMultiAz), S3, CloudFront, IAM user, budget"
  Write-Host "  Daily database copy to India: $IndiaBackup. Slow-query log: $SlowQueryLog."
  if ($Yes) { return }
  $answer = Read-Host 'Type DEPLOY to continue'
  if ($answer -cne 'DEPLOY') { throw 'Cancelled; nothing was changed.' }
}

# create-stack rather than deploy for the first create: deploy would block
# until the certificate is issued, before showing the record that issues it.
function Deploy-Certificate {
  $status = Get-StackStatus $CertRegion $CertStack
  if ($status -eq 'REVIEW_IN_PROGRESS') {
    throw ("$CertStack is in REVIEW_IN_PROGRESS. Delete it (aws cloudformation delete-stack --profile $AwsProfile " +
      "--region $CertRegion --stack-name $CertStack) and re-run.")
  }

  if ($null -eq $status) {
    $null = Invoke-Aws -Arguments @(
      'cloudformation', 'create-stack', '--region', $CertRegion, '--stack-name', $CertStack,
      '--template-body', ('file://' + (Join-Path $ScriptDir 'media-cert.yaml')),
      '--parameters', "ParameterKey=MediaDomainName,ParameterValue=$MediaDomain",
      '--tags', "Key=Project,Value=$Prefix", 'Key=ManagedBy,Value=cloudformation')
    $status = 'CREATE_IN_PROGRESS'
  }

  if ($status -eq 'CREATE_IN_PROGRESS') {
    $script:ActiveStack = @{ Region = $CertRegion; Name = $CertStack }
    Write-Host ''
    Write-Host "==> $CertStack ($CertRegion)" -ForegroundColor Cyan
    # The ARN exists once CloudFormation has asked ACM for the certificate.
    # The stack resource is asked first; ACM itself is the fallback, used
    # only when exactly one pending certificate has this domain.
    $certArn = $null
    for ($i = 0; $i -lt 30 -and -not $certArn; $i++) {
      $id = Invoke-Aws -Quiet -AllowFailure -Arguments @(
        'cloudformation', 'describe-stack-resource', '--region', $CertRegion, '--stack-name', $CertStack,
        '--logical-resource-id', 'MediaCertificate',
        '--query', 'StackResourceDetail.PhysicalResourceId', '--output', 'text')
      if ($id -like 'arn:*') { $certArn = $id; break }
      $pending = Invoke-Aws -Quiet -AllowFailure -Arguments @(
        'acm', 'list-certificates', '--region', $CertRegion, '--certificate-statuses', 'PENDING_VALIDATION',
        '--query', "CertificateSummaryList[?DomainName=='$MediaDomain'].CertificateArn", '--output', 'text')
      $arns = @("$pending" -split '\s+' | Where-Object { $_ -like 'arn:*' })
      if ($arns.Count -eq 1) { $certArn = $arns[0] } else { Start-Sleep -Seconds 10 }
    }
    if (-not $certArn) { throw "CloudFormation has not requested the certificate after 5 minutes. Check $CertStack in the console ($CertRegion)." }

    # ACM fills in the validation record a few seconds after the request.
    $record = $null
    for ($i = 0; $i -lt 30 -and -not $record; $i++) {
      $json = Invoke-Aws -Arguments @(
        'acm', 'describe-certificate', '--region', $CertRegion, '--certificate-arn', $certArn,
        '--query', 'Certificate.DomainValidationOptions[0].ResourceRecord', '--output', 'json')
      if ($json -and $json -ne 'null') { $record = $json | ConvertFrom-Json } else { Start-Sleep -Seconds 10 }
    }
    if (-not $record) { throw 'ACM has not published the validation record yet. Re-run in a few minutes.' }

    Write-Host ''
    Write-Host 'ACTION NEEDED - add this DNS record in Hostinger hPanel (README step 2):' -ForegroundColor Yellow
    Write-Host '  Type   : CNAME'
    Write-Host "  Name   : $(Get-HostPart ([string]$record.Name))"
    Write-Host "  Target : $(([string]$record.Value).TrimEnd('.'))"
    Write-Host '  TTL    : 300'
    Write-Host "  (full record name: $(([string]$record.Name).TrimEnd('.')))"
    Write-Host ''
    Write-Host 'Waiting for ACM to validate. This usually takes 5-30 minutes after the record is added; the wait gives up after about 40.'
    $validated = Invoke-AwsLive -AllowFailure -Arguments @(
      'acm', 'wait', 'certificate-validated', '--region', $CertRegion, '--certificate-arn', $certArn)
    if (-not $validated) {
      throw ("The certificate for $MediaDomain is not validated yet. Check the Hostinger record and re-run: this " +
        'script picks up where it left off. To launch now on the *.cloudfront.net address instead, set ' +
        'useCustomDomain to false in params.local.json and re-run.')
    }
    Invoke-AwsLive -Arguments @('cloudformation', 'wait', 'stack-create-complete', '--region', $CertRegion, '--stack-name', $CertStack)
    $script:ActiveStack = $null
  } else {
    Assert-StackReady $CertRegion $CertStack $status
    Deploy-Stack $CertRegion $CertStack 'media-cert.yaml' @("MediaDomainName=$MediaDomain")
  }

  $outputs = Get-StackOutputs $CertRegion $CertStack
  if (-not $outputs['MediaCertificateArn']) { throw "$CertStack has no MediaCertificateArn output." }
  return [string]$outputs['MediaCertificateArn']
}

# $IndiaCopy false leaves both India-copy routes off for this pass.
function New-MainOverrides([string]$CertArn, [hashtable]$Replica, [bool]$Protect, [bool]$IndiaCopy) {
  $backupKey = ''
  $indiaVault = ''
  if ($IndiaCopy -and $IndiaBackup -eq 'rds-replication') { $backupKey = [string]$Replica['BackupReplicaKmsKeyArn'] }
  if ($IndiaCopy -and $IndiaBackup -eq 'aws-backup') { $indiaVault = [string]$Replica['IndiaBackupVaultArn'] }
  return @(
    "NamePrefix=$Prefix",
    "MediaDomainName=$MediaDomain",
    "MediaCertificateArn=$CertArn",
    "CorsAllowedOrigins=$CorsOrigins",
    "ReplicaMediaBucketArn=$($Replica['ReplicaMediaBucketArn'])",
    "ReplicaPrivateBucketArn=$($Replica['ReplicaPrivateBucketArn'])",
    "BackupReplicaKmsKeyArn=$backupKey",
    "BackupReplicaRegion=$ReplicaRegion",
    "IndiaBackupVaultArn=$indiaVault",
    "DBInstanceClass=$DbClass",
    "DBEngineVersion=$DbVersion",
    "DBMultiAZ=$(ConvertTo-CfnBool $DbMultiAz)",
    "DBDeletionProtection=$(ConvertTo-CfnBool $Protect)",
    "DBPerformanceInsights=$(ConvertTo-CfnBool $DbInsights)",
    "DBSlowQueryLog=$SlowQueryLog",
    "BudgetEmail=$BudgetEmail",
    "MonthlyBudgetUsd=$BudgetUsd"
  )
}

# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------

try {
  Test-Preflight
  Confirm-Plan

  # 1. Certificate (us-east-1)
  $certArn = ''
  if ($UseCustomDomain) {
    $certArn = Deploy-Certificate
  } else {
    Write-Host ''
    Write-Host 'Skipping the media certificate (useCustomDomain is false). Media will be served on the *.cloudfront.net address.'
  }

  # 2. Replica (ap-south-1)
  Assert-StackReady $ReplicaRegion $ReplicaStack (Get-StackStatus $ReplicaRegion $ReplicaStack)
  Deploy-Stack $ReplicaRegion $ReplicaStack 'replica.yaml' @("NamePrefix=$Prefix")
  $replica = Get-StackOutputs $ReplicaRegion $ReplicaStack
  foreach ($key in @('ReplicaMediaBucketArn', 'ReplicaPrivateBucketArn', 'BackupReplicaKmsKeyArn', 'IndiaBackupVaultArn')) {
    if (-not $replica[$key]) { throw "$ReplicaStack has no $key output." }
  }

  # 3. Main (eu-west-2). The first create builds everything with database
  # deletion protection and the India copy off, so a failure anywhere rolls
  # back cleanly. Each later pass is a quick in-place update: protection
  # first, then the India copy, whose failure rolls back only that update
  # and leaves the database standing.
  $mainStatus = Get-StackStatus $MainRegion $MainStack
  Assert-StackReady $MainRegion $MainStack $mainStatus
  $firstCreate = ($null -eq $mainStatus) -or ($mainStatus -eq 'REVIEW_IN_PROGRESS')
  $indiaCopy = ($IndiaBackup -ne 'off')
  if ($firstCreate) {
    Write-Host ''
    Write-Host 'First create of the main stack: about 30-45 minutes (CloudFront, then the Multi-AZ database).'
    Deploy-Stack $MainRegion $MainStack 'main.yaml' (New-MainOverrides $certArn $replica $false $false)
    if ($DbProtect -and $indiaCopy) {
      Write-Host 'Switching on deletion protection for the database...'
      Deploy-Stack $MainRegion $MainStack 'main.yaml' (New-MainOverrides $certArn $replica $true $false)
    }
    if ($indiaCopy) {
      Write-Host "Switching on the daily database copy to $ReplicaRegion ($IndiaBackup)..."
    } elseif ($DbProtect) {
      Write-Host 'Switching on deletion protection for the database...'
    }
  }
  try {
    # Skipped only after a first create that had nothing left to switch on.
    if (-not $firstCreate -or $DbProtect -or $indiaCopy) {
      Deploy-Stack $MainRegion $MainStack 'main.yaml' (New-MainOverrides $certArn $replica $DbProtect $indiaCopy)
    }
  } catch {
    if ($IndiaBackup -eq 'rds-replication') {
      throw ("$($_.Exception.Message) A failed update is rolled back without deleting the database. If the " +
        'reasons below are about backup replication, set indiaBackup to "aws-backup" in params.local.json and re-run.')
    }
    throw
  }
  $script:ActiveStack = $null

  # Summary. Outputs hold names, ARNs and endpoints only - no secrets.
  Write-Host ''
  Write-Host '==> Outputs' -ForegroundColor Cyan
  if ($UseCustomDomain) { Show-StackOutputs $CertRegion $CertStack }
  Show-StackOutputs $ReplicaRegion $ReplicaStack
  Show-StackOutputs $MainRegion $MainStack

  $main = Get-StackOutputs $MainRegion $MainStack
  Write-Host ''
  Write-Host 'Done. Next (infra/aws/README.md):' -ForegroundColor Green
  if ($UseCustomDomain) {
    Write-Host "  - Step 6: Hostinger CNAME  Name: $(Get-HostPart $MediaDomain)  Target: $($main['MediaDistributionDomainName'])"
  }
  Write-Host '  - Step 7: bootstrap the database as the master user (bootstrap-db.sql).'
  Write-Host "  - Step 8: create the $($main['AppStorageUserName']) access key for Vercel."
  exit 0
} catch {
  Write-Host ''
  Write-Host "STOPPED: $($_.Exception.Message)" -ForegroundColor Red
  if ($script:ActiveStack) { Show-StackFailures $script:ActiveStack.Region $script:ActiveStack.Name }
  exit 1
}
