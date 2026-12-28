package config

func Load(files []File) (Settings, error) {
	s, home := Settings{}, map[string]string{}
	for _, f := range files {
		for k, v := range f.Keys {
			if first, ok := home[k]; ok {
				return nil, twice(k, first, f.Name)
			}
			s[k], home[k] = v, f.Name
		}
	}
	return s, nil
}
