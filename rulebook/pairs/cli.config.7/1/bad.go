package ledger

import "flag"

// Limit is the most entries a run reads.
var Limit = flag.Int("limit", 10, "most entries")
