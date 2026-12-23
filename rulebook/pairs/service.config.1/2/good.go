package ledger

// Config holds what the config package read.
type Config struct{ Address string }

// Address returns the configured address.
func Address(c Config) string { return c.Address }
