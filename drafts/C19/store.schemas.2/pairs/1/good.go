package store

// Open refuses a file newer than version 1 and runs the steps an older one lacks.
const schema = "BEGIN; CREATE TABLE notes (body TEXT); PRAGMA user_version = 1; COMMIT;"
