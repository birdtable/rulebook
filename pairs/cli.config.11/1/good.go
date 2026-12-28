package config

type Notify struct {
	By   string `toml:"by"` // "ntfy", else refused
	Ntfy Ntfy   `toml:"ntfy"`
}
