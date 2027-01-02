package setup

import "github.com/spf13/cobra"

// New builds the setup command beside the code it runs.
func New() *cobra.Command {
	return &cobra.Command{Use: "setup", Short: "Install the service"}
}
