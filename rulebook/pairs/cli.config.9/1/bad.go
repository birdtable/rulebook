package config

func Load(files []File) Settings {
	s := Settings{}
	for _, f := range files {
		for k, v := range f.Keys {
			s[k] = v // the last file wins
		}
	}
	return s
}
