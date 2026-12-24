# gates.measures.2

## Built in
A JSON schema can state it; no pinned tool is wired to this file.

One part, one binding.

## 1. null-metric
Job: Require each metric to hold a number, or null with a reason. Fail a number that stands beside an unmeasured reason.
Reads: gate/metrics.json: {metrics:[{name, value, reason?}]}.
Message: `<name>: an unmeasured metric is null with a reason, never a number`
Bad pair: 0 stands for unmeasured (one tree).
Also refused, with no pair of its own: null with no reason.
Misses: A 0 with no reason for something never measured; metrics printed anywhere else.

## Notes
gragas writes no metrics file (its one trace is 'floor: unmeasured' in gate/budgets.yaml): the form is mine.
