package conf

type Config struct{ Name string }

func Parse(b []byte) (Config, error) { return Config{Name: string(b)}, nil }
