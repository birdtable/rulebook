module example.com/ledger

go 1.27.4

require github.com/benbjohnson/clock v0.0.0

replace github.com/benbjohnson/clock => ./testdata/clock
