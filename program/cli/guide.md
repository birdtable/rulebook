# Command line programs

Type: guide. Status: current. As of 2026-12-23.

A command line program is read by people and by other programs, and it changes their machines. Most of our approach follows from taking all three seriously.

Scripts need something stable, so endings have fixed meanings, machine output is one versioned document apart from the diagnostics, and the command surface is recorded so a change to it is seen. People need something honest and calm: help that matches the code, errors that say what to type next, unknown values shown as unknown, and one shared look across programs. Away from a terminal there is nobody to watch or answer, so output goes plain and questions are not asked.

Anything that writes to a machine is where we are most careful. A person sees the plan before it happens, running twice does no harm, success is reported after reading the result back, and there is a record to undo from. Files and settings a person wrote are theirs: we touch only our own lines.

## Room for many builders

When each new command adds a line to a root file, a menu, a help page and a shared golden, every pair of builders collides there. We are moving toward one package per command family that declares itself, keeps its tests and goldens beside it, and is joined by a generator. A conflict in the generated file is settled by running the generator, and checks that span all commands walk the joined result. A generated join is preferred to self-registration, which makes the command set depend on import side effects. The price is losing the single hand-kept list, which generated documents give back.
