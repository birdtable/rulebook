package cli

import "flag"

func flags() *string {
	fs := flag.NewFlagSet("app", flag.ContinueOnError)
	return fs.String("api-token", "", "the service credential")
}
