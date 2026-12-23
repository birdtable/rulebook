package ledger

// Runner starts a program for the caller.
type Runner interface {
	Run(name string, args ...string) error
}

// Sync starts the program through the runner.
func Sync(r Runner) error {
	return r.Run("rsync", "-a")
}
