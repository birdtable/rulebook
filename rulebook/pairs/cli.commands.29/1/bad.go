package key

import "github.com/spf13/cobra"

var cmd = &cobra.Command{Use: "key", Short: "Manage keys"}

func init() {
	cli.Root.AddCommand(cmd)
}
