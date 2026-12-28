package run

func Undo(fs FS, r Record) error {
	f := r.File
	if fs.Digest(f.Path) != f.After {
		return changedSince(r, f.Path)
	}
	return fs.Write(f.Path, f.Before)
}
