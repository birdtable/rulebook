package rules

import rego.v1

banned := {"node-fetch": "fetch", "rimraf": "fs.rm", "mkdirp": "fs.mkdir"}

sections := {"dependencies", "optionalDependencies", "peerDependencies"}

deny_supply_intake_7 contains msg if {
	some section in sections
	some name, _ in input[section]
	msg := sprintf("supply.intake.7: %s does what %s already does", [name, banned[name]])
}
