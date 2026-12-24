package plant

import "db"

// A test may open storage itself.
func openInTest() { db.Open() }
