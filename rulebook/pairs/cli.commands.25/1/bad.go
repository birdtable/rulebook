package run

func Undo(fs FS, r Record) error {
	for _, f := range r.Files {
		if err := fs.Write(f.Path, f.Before); err != nil {
			return err
		}
	}
	return nil
}
