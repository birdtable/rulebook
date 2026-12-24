package rules

import rego.v1

peers := {"eslint", "typescript", "prettier"}

shared if {
	regex.match(`(^|[/-])(eslint-config|tsconfig|prettier-config)(-[a-z0-9-]+)?$`, input.name)
	object.get(input, "private", false) != true
}

deny_supply_bumps_7 contains msg if {
	shared
	some name in peers
	input.dependencies[name]
	msg := sprintf("supply.bumps.7: %s is a lint or compiler tool; declare it in peerDependencies", [name])
}

deny_supply_bumps_7 contains msg if {
	shared
	some name in peers
	input.peerDependencies[name] == "*"
	msg := sprintf("supply.bumps.7: the peer %s declares no range", [name])
}
