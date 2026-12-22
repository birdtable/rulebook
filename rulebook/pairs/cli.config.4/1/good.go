package cli

import "flag"

func flags() *string {
	fs := flag.NewFlagSet("app", flag.ContinueOnError)
	return fs.String("api-token-file", "", "a file holding the service credential")
}

func more(fs *flag.FlagSet) *string {
	return fs.String("format", "token", "the output format")
}
