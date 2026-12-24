# Python

Type: guide. Status: current. As of 2026-12-23.

Python finds many mistakes only when a line runs. This part offers a development cycle that finds more of them earlier. All of it is optional.

The idea at commit is that a check reports and does not rewrite. The environment is made repeatable with exact pins or hashes and rebuilt only when they change, so a pass on one day or host means something on the next, and a push does not pay for an install it does not need.

At push, byte compiling and an import smoke test reach files that no test loads. Tests run in parallel with the type checker as a separate member, so a failure says which one it was. A replay of a checked-in input against expected output is a cheap proof that the program starts and still does its job. Secret and vulnerability scans round it off.
