# PostgreSQL

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the postgres part. It sums up what the rules of this part ask of a program that keeps data in PostgreSQL. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

This guide covers connections and transactions, queries, migrations, the schema and the engine tests run on.

## 1. Connections and transactions

The most connections the services can open must be computed and checked against the cluster limit. Transactions must be opened through one shared helper that retries with a bound. A transaction that reads and then writes may state its invariant and isolation level.

## 2. Queries and migrations

Query types must be generated from one data model. Migrations must be numbered, append-only and checksummed, stay compatible with the running version, and date the removal of anything they expand. Their text must carry a class header and no down script, and each must pass a lock lint. A new index may name the query it serves.

## 3. Schema and engine

Naming, constraints, keys and references must hold in the live schema. Every insert-if-absent must be backed by a unique index, a fact table must refuse update and delete, and a library's tables must sit in its own schema. Tests must run on the engine version production runs.
