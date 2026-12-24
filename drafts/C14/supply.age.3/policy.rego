package rules

import rego.v1

deny_supply_age_3 contains msg if {
	some entry in input.minimumReleaseAgeExclude
	contains(entry, "*")
	msg := sprintf("supply.age.3: %s lets through packages it does not name", [entry])
}
