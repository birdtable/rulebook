package cli

import "github.com/spf13/cobra"

// Root builds the root command from the generated join.
func Root() *cobra.Command {
	root := &cobra.Command{Use: "p"}
	for _, family := range families {
		root.AddCommand(family.New())
	}
	return root
}
