# Stores and state

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the store part. It sums up what the rules of this part ask of a program that keeps data. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

Data outlives the code that wrote it. This guide covers the seam to the store, files a program writes, and what keeps data consistent.

## 1. The seam

The entry layer must never reach a store directly and must call the store's one package. A service must read and write only the tables it owns. The writers of each persisted store should be recorded as data that a tool walks.

## 2. Files

Every state or config file must be replaced whole by the atomic write. A journal line must be one write ending in a newline, and a reader must skip and count a torn line. A secret must be written with its final mode in an owner-only folder. A path or archive from outside may be confined and limited before use.

## 3. Consistency

A status vocabulary must be declared once and compared everywhere it appears. The intent must be written before the effect, and a message must not be published inside a database transaction. A lock across hosts may hand out a fencing token that the store checks.
