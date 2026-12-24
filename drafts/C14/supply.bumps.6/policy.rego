package rules

import rego.v1

# A private package is used inside its own repository: nobody pins it.
deny_supply_bumps_6 contains msg if {
	regex.match(`(^|[/-])(eslint-config|tsconfig|prettier-config)(-[a-z0-9-]+)?$`, input.name)
	object.get(input, "private", false) != true
	not input.version
	msg := sprintf("supply.bumps.6: the shared config %s has no version", [input.name])
}
