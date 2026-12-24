package rules

import rego.v1

early(version) if regex.match(`^[~^=v ]*0\.`, version)

early(version) if regex.match(`^[~^=v ]*\d+\.\d+\.\d+-`, version)

deny_supply_health_2 contains msg if {
	some name, version in input.dependencies
	early(version)
	msg := sprintf("supply.health.2: %s %s is a 0.x or prerelease version", [name, version])
}
