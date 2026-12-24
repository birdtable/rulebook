// Package executor is the one writer.
package executor

import "db"

var Held *db.Writer = db.Open()
