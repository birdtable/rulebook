module example.com/ledger

go 1.27.4

require github.com/prometheus/procfs v0.0.0

replace github.com/prometheus/procfs => ./testdata/procfs
