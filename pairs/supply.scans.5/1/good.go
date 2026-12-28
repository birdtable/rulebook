package files

func list(dir string) ([]byte, error) {
	return exec.Command("ls", "--", dir).Output()
}
