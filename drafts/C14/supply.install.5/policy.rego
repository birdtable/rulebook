package rules

import rego.v1

deny_supply_install_5 contains msg if {
	object.get(input, "strictPeerDependencies", false) != true
	msg := "supply.install.5: set strictPeerDependencies: true, so a lagging peer is replaced or overridden on record"
}
