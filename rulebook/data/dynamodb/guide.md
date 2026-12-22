# DynamoDB

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the dynamodb part. It sums up what the rules of this part ask of a program that keeps data in DynamoDB. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

This guide covers keys, queries and writes.

## 1. Keys

Keys must be built only by the shared key builder, and each table must have a checked-in list of access patterns that every query maps to. A design note may state the highest write rate of one partition key.

## 2. Queries, writes and changes

A scan must run only in a migration or a listed export. Every insert-if-absent and read-modify-write must use a condition expression in the same call. Where an item carries a time-to-live attribute, a read that must not see an expired item must check the attribute itself. A change to what a table holds must be additive where it can be, or else a resumable migration with a written plan.
