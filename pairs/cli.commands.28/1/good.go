package restore

func Into(fs FS, dir string, c Copy) error {
	if fs.Served(dir) {
		return errServed
	}
	if fs.Free(filepath.Dir(dir)) < c.Size() {
		return errNoSpace
	}
	if err := fs.Mkdir(dir, 0o700); err != nil {
		return err // exists, or is a link
	}
	return c.Unpack(dir)
}
