package config

func Migrate(fs FS, old Config) error {
	return fs.Write(path, convert(old))
}
