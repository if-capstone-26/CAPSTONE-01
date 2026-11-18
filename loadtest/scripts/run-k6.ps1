# Runs one k6 scenario against the capstone-loadtest Compose project, sampling docker stats meanwhile.
# Results (k6 summary .txt/.json and docker-stats .csv) land in loadtest/results/.
param(
  [ValidateSet('smoke', 'load', 'stress', 'soak')][string]$Scenario = 'smoke',
  [ValidateSet('realistic', 'aggregation')][string]$Mix = 'realistic',
  [int]$Repeat = 1,
  [string]$Image = 'grafana/k6:1.0.0',
  [string]$Network = 'capstone-loadtest_default',
  [string]$BaseUrl = 'http://backend:3000',
  [string[]]$K6Env = @()
)
$root = Split-Path -Parent $PSScriptRoot
$results = Join-Path $root 'results'
New-Item -ItemType Directory -Force $results | Out-Null
$sampler = Join-Path $PSScriptRoot 'docker-stats.ps1'

for ($run = 1; $run -le $Repeat; $run++) {
  Write-Host "== $Scenario ($Mix), run $run of $Repeat"
  $statsFile = Join-Path $results ("{0}-{1}-run{2}-{3:yyyyMMdd-HHmmss}-docker-stats.csv" -f $Scenario, $Mix, $run, (Get-Date))
  $stats = Start-Job -FilePath $sampler -ArgumentList $statsFile
  $extra = @()
  foreach ($pair in $K6Env) { $extra += @('-e', $pair) }
  docker run --rm --network $Network `
    -v "${root}\k6:/scripts:ro" -v "${results}:/results" `
    -e "BASE_URL=$BaseUrl" -e "MIX=$Mix" @extra `
    $Image run "/scripts/$Scenario.js"
  Stop-Job $stats; Remove-Job $stats
}
