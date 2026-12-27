package install

func Uninstall(fs FS, d Dirs, purge bool) error {
	if err := fs.Remove(d.Binary); err != nil {
		return err
	}
	if !purge {
		return nil
	}
	return fs.RemoveAll(d.State)
}
