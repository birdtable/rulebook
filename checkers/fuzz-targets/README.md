# fuzz-targets

The rulebook's check for tests.generated.1: a parser of input the program did not write has a fuzz target with seeds
checked in. Plain JavaScript for node, no dependency. `check(input)` reads nothing but input.

The one entry is `tests-generated-1`. Its place `parsers` lists the folders of the parser packages; with none listed, or
with a listed folder that holds no Go file, the entry is in `notJudged`, never passed.

Each listed package needs, in a test file of its own folder, a `func FuzzXxx(f *testing.F)` at the start of a line, and
at least one file under `testdata/fuzz/FuzzXxx/`. Seeds given only by `f.Add` do not count.

What it does not see: parsers in other languages than Go; long fuzz runs at the slow tier; whether every parser is on the
list; whether the target calls the parser; a target in a block comment, or one whose `testing` import has another name.
Any file in the folder counts as a seed, a `.gitkeep` too.
