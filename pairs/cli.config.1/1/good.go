package ledger

// Settings is what the config helper resolved.
type Settings struct{ Mode string }

// Mode takes the resolved setting.
func Mode(s Settings) string {
	return s.Mode
}
