package ledger

func helper() int { return 1 }

// Total uses its helper.
func Total() int { return helper() }
