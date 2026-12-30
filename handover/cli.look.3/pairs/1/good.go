package view

func line(done, all int, size int64) string {
	return ui.Count(done, all, "file") + ", " + ui.Bytes(size)
}

func style(share int) string {
	return fmt.Sprintf("width: %d%%", share)
}
