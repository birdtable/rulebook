// Package plant opens storage for writing itself.
package plant

import "db"

var held *db.Writer // want `send this write through the executor`

func write() {
	held = db.Open() // want `send this write through the executor`
	open := db.Open  // want `send this write through the executor`
	open()
}

func pooled(p db.Pool) {
	db.Default = p // want `send this write through the executor`
	p.Take()       // want `send this write through the executor`
}

//rulebook:allow arch.ports.14 a migration that runs before the executor
var migrating = db.Open()
