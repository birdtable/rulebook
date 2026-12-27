package cli

import "example.com/app/internal/flags"

func options(key *string) *string {
	fs := flags.NewFlagSet("app")
	fs.StringP("db-password", "p", "", "the database password")
	fs.StringVar(key, "api-key", "", "the service key")
	return fs.String("api-token", "", "the service credential")
}
