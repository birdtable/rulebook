package store

import (
	"testing"

	"example.com/app/internal/testenv"
)

func TestList(t *testing.T) {
	db := testenv.Database(t)
	_ = db
}
