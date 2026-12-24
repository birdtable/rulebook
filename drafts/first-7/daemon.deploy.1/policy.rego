package rules

import rego.v1

compose if data.conftest.file.name in {"compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"}

loopback(host) if startswith(host, "127.")

loopback(host) if host in {"::1", "[::1]"}

# A variable stands for one part of a port.
filled(port) := regex.replace(port, `\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*`, "VAR")

# An address, or a whole port, that only a variable gives is not judged.
unknown(text) if text == "VAR"

unknown(text) if regex.match(`^VAR:[^:]*:`, text)

# "8080" and "8080:80" open every address, "${PORT}:80" too; "127.0.0.1:8080:80" does not.
open(port) if {
	is_string(port)
	text := filled(port)
	not unknown(text)
	not startswith(text, "127.")
	not startswith(text, "[::1]:")
	not startswith(text, "::1:")
}

open(port) if is_number(port)

open(port) if {
	is_object(port)
	host := object.get(port, "host_ip", "")
	not loopback(host)
	not contains(host, "$")
}

deny_daemon_deploy_1 contains msg if {
	compose
	some name, service in input.services
	some port in service.ports
	open(port)
	msg := sprintf("daemon.deploy.1: service %s publishes a port on every address; bind it to 127.0.0.1", [name])
}
