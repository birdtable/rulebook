# Services

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the service part. It sums up what the rules of this part ask of a program that other programs call. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A service has readers it cannot see. This guide covers its contract, events and consumers, who may call it, calls it makes, errors and logs, jobs, configuration and its test cycle.

## 1. The contract

The API contract must be regenerated from code and compared in the gate with the committed copy and with the merge base. A program must declare whether its readers are owned or independent, and change its contract by that mode. An operation must not return a status its contract does not declare, and a GET must not change state. A program must declare one casing for fields, parameters and values. A provider must name no consumer, and an answer must carry meaning and no layout. A numeric field must name its unit. A consumer of your other programs must pin the provider's published examples and run its real parsers over them. An operation that is not safe to repeat should take an idempotency key.

A command whose goal already holds may return success, and an effect that completes later may be described with how a caller learns of it.

## 2. Events

Every event payload must be defined once by its emitter, with its schema committed, on a base envelope with a schema version, event id and actor. The event's catalogue entry must name its owner, data class, visibility and status. An outbox row must be the event as the contract defines it, validated inside the transaction, and the bus name must be derived from the stage. A breaking change must follow the program's reader mode: a new family with a sunset for independent readers.

A new family may state its consumers and carry one fact.

## 3. Consumers

A message that arrives twice must change nothing the second time, and the processing key must live at least as long as a message can return. A queue consumer must report failure per item and fit its batch inside its timeout. It must ignore unknown fields of an event, while a file a person wrote refuses unknown keys. A catalogue entry may state its policy for late and out-of-order events.

## 4. Who may call

Every route must declare its callers and permission, and the access catalogue must be regenerated, compared and pass a shared conformance test. A request no source vouches for must be refused on every route, with no guest answer. The acting identity must never come from the request body. Where a door names the visitor, the server must refuse what the page hides. The server must apply field visibility through one owner module, and filter list reads to what the caller may read. A service must keep no accounts or login page of its own, and only the identity owner may touch the identity provider or sign tokens. An identity source must give a person and role names, never permissions. Permission mappings must point only at live definitions. A token a program issues must be stored only as a hash. Acts reserved to a person must be an explicit, tested list, and every change of rights must be appended to a history.

A change that adds a route or target may answer what is newly reachable and by whom.

## 5. Calls it makes

Every outbound call must have a timeout, and the shared client must throw on failure and never return a default. Retry must live in that client alone, for idempotent calls, with backoff, jitter and a budget. A consumer that calls an outside API must be rate-limited below its limit. A party outside the system should get only a credential issued for it. A stored customer address may be resolved and checked against an allow list before a fetch.

## 6. Errors, logs and configuration

A catch must not be empty or return a default. Error codes must come from a closed typed list that the contract names, and messages must be for developers, never shown to users. Logs must be structured, carry a correlation id, redact secrets and never log bodies. A liveness check must not call a dependency, and a readiness check must. The environment must be read only in the config module and named paths, and the origin check's mode must be a literal in code. A service that runs jobs must record each run in one shared schema.

## 7. The test cycle

Integration tests may use one container per package and a database per test from a migrated template, with images pinned by digest and pulled before the run. The tier may sit in push or release, with a skipped database test counted. A release may run an end-to-end tier over real state, and the hub may deploy after it.
