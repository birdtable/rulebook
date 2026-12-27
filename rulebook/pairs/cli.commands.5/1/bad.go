package install

func Uninstall(fs FS, d Dirs) error {
	if err := fs.Remove(d.Binary); err != nil {
		return err
	}
	return fs.RemoveAll(d.State)
}
