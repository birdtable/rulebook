package store

import (
	"database/sql"
	"testing"
)

func TestList(t *testing.T) {
	db, _ := sql.Open("postgres", "dbname=app")
	_ = db
}
