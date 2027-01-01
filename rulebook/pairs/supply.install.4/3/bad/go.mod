module example.com/ledger

go 1.27.4

require example.com/money v0.0.0-20260811164956-006e29f97886

replace example.com/money => ./testdata/money
