package view

func line(done, all int, size int64) string {
	return fmt.Sprintf("%d/%d files, %.1f GB", done, all, float64(size)/1e9)
}
