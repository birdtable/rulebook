package rules

import rego.v1

floating(image) if image in {"postgres", "postgres:latest", "postgres:alpine"}

deny_postgres_engine_1 contains msg if {
	some name, service in input.services
	floating(service.image)
	msg := sprintf("postgres.engine.1: service %s names no Postgres version (%s); name the one production runs", [name, service.image])
}
