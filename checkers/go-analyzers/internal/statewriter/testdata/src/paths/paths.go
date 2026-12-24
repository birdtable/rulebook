// Package paths makes the state files' paths.
package paths

func Ledger() string { return "/var/state/ledger" }

func Cache() (string, error) { return "/var/state/cache", nil }
