# Runs the 10k-line parse bench pinned to one core (hybrid CPUs schedule benchmarks onto
# efficiency cores otherwise) and prints the best result of several runs.
#   pwsh engine/scripts/bench-pinned.ps1 [-Mask 0x1] [-Runs 5]
param([int]$Mask = 0x1, [int]$Runs = 5)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    cargo test -p selfscribe-conformance --release --test bench --no-run 2>&1 | Out-Null
    $exe = (Get-ChildItem target\release\deps\bench-*.exe | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
    $best = [double]::MaxValue
    for ($i = 0; $i -lt $Runs; $i++) {
        $err = New-TemporaryFile
        $p = Start-Process -FilePath $exe -ArgumentList '--ignored', '--nocapture', 'bench_10k' -NoNewWindow -PassThru `
            -RedirectStandardError $err.FullName -RedirectStandardOutput ([IO.Path]::GetTempFileName())
        try { $p.ProcessorAffinity = [IntPtr]$Mask } catch {}
        $p.WaitForExit()
        $line = (Get-Content $err.FullName | Select-String 'bench_10k:').Line
        Remove-Item $err.FullName
        if ($line -match 'parse best ([0-9.]+)(ms|µs)') {
            $ms = [double]$Matches[1]; if ($Matches[2] -eq 'µs') { $ms = $ms / 1000 }
            $best = [Math]::Min($best, $ms)
            Write-Host $line
        }
    }
    Write-Host ("best of {0} pinned runs (mask 0x{1:x}): {2:N3} ms" -f $Runs, $Mask, $best)
} finally { Pop-Location }
