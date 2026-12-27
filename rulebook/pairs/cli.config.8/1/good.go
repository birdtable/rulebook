package config

func Migrate(fs FS, old Config, apply bool) error {
	next := convert(old)
	if err := sameMeaning(old, parse(next)); err != nil {
		return err
	}
	if !apply {
		return printPlan(old, next)
	}
	if err := fs.Keep(path); err != nil {
		return err
	}
	printWayBack(path)
	return fs.Write(path, next)
}
