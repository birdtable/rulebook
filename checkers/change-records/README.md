# change-records

The checks that a change brings its record along. A release holds it, and
[rulebook-checks](../rulebook-checks/README.md) runs what a project's config names. A rule's binding names an entry
and fills its places.

`check(input)` in `check.mjs` takes the [runner's input](../README.md#the-input) and gives `{findings, notJudged}`. It reads no disk, runs
no git and starts no program. A change is read against `base`; with none, an entry that needs it is not judged. The
input holds no commit and no history. `read.mjs` and `input.mjs` are the shared copies.

| Entry | Places | Options |
|---|---|---|
| `supply-intake-3` | `manifests`, `intake-record` | `licences`, `releaseDays`, `today` |
| `supply-intake-8` | `banned-libraries` | |
| `web-delivery-5` | `surfaces`, `surface-signatures` | |
| `docs-samples-3` | `behaviour-records`, `documents`, `no-docs` | |
| `arch-structure-8` | `live-paths`, `refactor-records` | |
| `arch-decisions-5` | `id-files` | `heading` |
| `daemon-resilience-7` | `recurring-runs`, `run-budgets` | |
| `supply-bumps-1` | `manifests` | `families`, `lockfiles` |

A change that loosens a place is not judged: a pattern the merge base's settings named for `manifests`, `surfaces`,
`behaviour-records`, `documents`, `live-paths`, `id-files` or `recurring-runs` that is named no more, or a document
that only a pattern added to `documents` takes.

`supply-bumps-1` takes a bump as a dependency a manifest names at the base and now with another version. With it may
change the manifests, the files of `lockfiles` and `vendor/`; names starting with one of `families` count as one.

## Misses

- `heading`, `licences` and `releaseDays` are not compared with the merge base's.
- A record or a list the base lacks is not judged where the change also takes away a file of the same ending; one kept beside a place pointed elsewhere is read as new.
- supply.intake.3 reads the fields a record states, not whether they are true; a licence written as an expression is not one of the list; a module only the lock file names is not seen.
- supply.intake.8 does not know whether a family is complete, and a row taken out whole is not seen.
- web.delivery.5 judges new surfaces only, not the sample of the others, and not who signed.
- docs.samples.3 is judged over the whole change, not the same commit; any document touched passes, whether or not it names the changed item; behaviour no listed record holds is not seen.
- arch.structure.8 sees a refactor only where a file leaves a live path; that the named commit is an ancestor is not seen, nor that the change keeps the named test or what it asserts; the transcripts of a move behind ports are not checked.
- arch.decisions.5 reads ids that open a heading; a reference to an id that has not landed is not checked; a number the landing step assigned is flagged, though the rule allows it; rule ids are gates.registry.3's.
- daemon.resilience.7 does not measure: it reads the record; a recurring run no unit file declares, and a change in the program it runs, are not seen.
- supply.bumps.1 is judged over the whole change, not the same commit; the cooldown and the trial counts are not seen; a version written in a catalog or workspace file is not read, and a source file a bump must change with it is found too.
