package restore

func Into(fs FS, dir string, c Copy) error {
	if err := fs.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	return c.Unpack(dir)
}
