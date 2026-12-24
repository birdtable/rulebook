package sqlite_test

import (
	"example.test/app/orders"
	"example.test/app/sqlite"
	"example.test/app/storetest"
	"testing"
)

func TestContract(t *testing.T) { storetest.Contract(t, sqlite.Store{}, orders.ErrDisk) }
