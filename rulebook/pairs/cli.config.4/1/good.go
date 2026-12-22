package cli

import (
	"flag"
	"log/slog"

	"example.com/app/internal/attribute"
)

func flags() *string {
	fs := flag.NewFlagSet("app", flag.ContinueOnError)
	return fs.String("api-token-file", "", "a file holding the service credential")
}

func more(fs *flag.FlagSet) *string {
	return fs.String("format", "token", "the output format")
}

func fields(v string) []any {
	return []any{slog.String("token_type", v), attribute.String("password_policy", v)}
}
