# Samples CPU and memory of the load-test containers every few seconds into a CSV until stopped.
param(
  [Parameter(Mandatory = $true)][string]$OutFile,
  [int]$IntervalSeconds = 2,
  [string]$Project = 'capstone-loadtest'
)
'timestamp,container,cpu_percent,mem_usage,mem_percent' | Out-File -Encoding utf8 $OutFile
while ($true) {
  $stamp = (Get-Date).ToString('o')
  docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}},{{.MemPerc}}' |
    Where-Object { $_ -like "$Project-*" } |
    ForEach-Object { "$stamp,$_" | Out-File -Append -Encoding utf8 $OutFile }
  Start-Sleep -Seconds $IntervalSeconds
}
