package files

func list(dir string) ([]byte, error) {
	return exec.Command("sh", "-c", "ls "+dir).Output()
}
