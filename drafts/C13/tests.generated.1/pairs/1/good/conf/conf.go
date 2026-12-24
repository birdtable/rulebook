package conf

type Config struct{ Name string }

func Parse(b []byte) (Config, error) { return Config{Name: string(b)}, nil }

func Format(c Config) []byte { return []byte(c.Name) }

func parseOwn(s string) int { return len(s) }
