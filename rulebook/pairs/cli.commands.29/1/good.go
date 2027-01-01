package key

import "github.com/spf13/cobra"

// New builds the command; the generated join adds it.
func New() *cobra.Command {
	cmd := &cobra.Command{Use: "key", Short: "Manage keys"}
	cmd.AddCommand(newAdd())
	return cmd
}
