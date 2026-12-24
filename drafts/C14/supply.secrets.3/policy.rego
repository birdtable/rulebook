package rules

import rego.v1

deny_supply_secrets_3 contains msg if {
	some key, _ in input
	regex.match(`^(NEXT_PUBLIC_|VITE_|PUBLIC_|EXPO_PUBLIC_|REACT_APP_)([A-Z0-9_]*_)?(SECRET|SECRET_KEY|PRIVATE_KEY|PASSWORD)$`, key)
	msg := sprintf("supply.secrets.3: %s is a secret-shaped key that the bundle publishes", [key])
}
