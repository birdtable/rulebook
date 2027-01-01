package cli

import (
	"github.com/spf13/cobra"

	"example.com/p/internal/cli/key"
	"example.com/p/internal/cli/unit"
)

// Root builds the root command.
func Root() *cobra.Command {
	root := &cobra.Command{Use: "p"}
	root.AddCommand(key.New(), unit.New())
	return root
}
