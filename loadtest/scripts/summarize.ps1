# Summarises repeated k6 runs from loadtest/results: per-run and median p50/p95/p99, error rate and RPS
# for the load phase, plus CPU and memory of the containers from the docker-stats CSV files.
#   .\loadtest\scripts\summarize.ps1 -Scenario load -Mix realistic
param(
  [ValidateSet('smoke', 'load', 'stress', 'soak')][string]$Scenario = 'load',
  [ValidateSet('realistic', 'aggregation')][string]$Mix = 'realistic',
  [int]$Last = 3
)
$results = Join-Path (Split-Path -Parent $PSScriptRoot) 'results'

function Median([double[]]$values) {
  $sorted = $values | Sort-Object
  if (-not $sorted) { return $null }
  $mid = [math]::Floor($sorted.Count / 2)
  if ($sorted.Count % 2) { return $sorted[$mid] }
  return ($sorted[$mid - 1] + $sorted[$mid]) / 2
}

$runs = Get-ChildItem $results -Filter "$Scenario-$Mix-20*.json" | Sort-Object LastWriteTime | Select-Object -Last $Last
if (-not $runs) { throw "No $Scenario-$Mix results in $results" }

$rows = @()
foreach ($run in $runs) {
  $data = Get-Content $run.FullName -Raw | ConvertFrom-Json
  $metrics = $data.metrics
  $seconds = $data.state.testRunDurationMs / 1000
  foreach ($prop in $metrics.PSObject.Properties) {
    if ($prop.Name -notmatch '^http_req_duration\{phase:load(,name:(?<name>.+))?\}$') { continue }
    $name = if ($Matches.name) { $Matches.name } else { 'ALL' }
    $v = $prop.Value.values
    if (-not $v.max) { continue }
    $failedKey = if ($name -eq 'ALL') { 'http_req_failed{phase:load}' } else { "http_req_failed{phase:load,name:$name}" }
    $rows += [pscustomobject]@{
      Run      = $run.BaseName
      Endpoint = $name
      P50      = $v.med
      P95      = $v.'p(95)'
      P99      = $v.'p(99)'
      Errors   = $metrics.$failedKey.values.rate * 100
      Rps      = if ($name -eq 'ALL') { $metrics.'http_reqs{phase:load}'.values.count / $seconds } else { $null }
    }
  }
}

"== $Scenario / $Mix, $($runs.Count) run(s): $($runs.BaseName -join ', ')"
$rows | Group-Object Endpoint | ForEach-Object {
  [pscustomobject]@{
    Endpoint   = $_.Name
    'p50 ms'   = [math]::Round((Median $_.Group.P50), 1)
    'p95 ms'   = [math]::Round((Median $_.Group.P95), 1)
    'p99 ms'   = [math]::Round((Median $_.Group.P99), 1)
    'p95 range' = '{0:n0}-{1:n0}' -f ($_.Group.P95 | Measure-Object -Minimum).Minimum, ($_.Group.P95 | Measure-Object -Maximum).Maximum
    'err %'    = [math]::Round((Median $_.Group.Errors), 2)
    'req/s'    = if ($_.Name -eq 'ALL') { [math]::Round((Median $_.Group.Rps), 1) } else { '' }
  }
} | Sort-Object Endpoint | Format-Table -AutoSize | Out-String -Width 200

$stats = Get-ChildItem $results -Filter "$Scenario-$Mix-run*-docker-stats.csv" | Sort-Object LastWriteTime | Select-Object -Last $Last
$statRows = foreach ($file in $stats) {
  $samples = Import-Csv $file.FullName
  $samples | Group-Object container | ForEach-Object {
    $cpu = $_.Group | ForEach-Object { [double]($_.cpu_percent -replace '%', '') }
    $mem = $_.Group | ForEach-Object {
      $used = ($_.mem_usage -split ' / ')[0]
      if ($used -match '([\d.]+)GiB') { [double]$Matches[1] * 1024 } elseif ($used -match '([\d.]+)MiB') { [double]$Matches[1] } else { 0 }
    }
    [pscustomobject]@{
      File          = $file.Name
      Container     = $_.Name
      Samples       = $_.Count
      'CPU avg %'   = [math]::Round(($cpu | Measure-Object -Average).Average, 1)
      'CPU max %'   = [math]::Round(($cpu | Measure-Object -Maximum).Maximum, 1)
      'Mem max MiB' = [math]::Round(($mem | Measure-Object -Maximum).Maximum, 0)
    }
  }
}
$statRows | Format-Table -AutoSize | Out-String -Width 200
