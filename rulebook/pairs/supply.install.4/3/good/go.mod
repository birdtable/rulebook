module example.com/ledger

go 1.27.4

require example.com/money v1.4.0

replace example.com/money => ./testdata/money
