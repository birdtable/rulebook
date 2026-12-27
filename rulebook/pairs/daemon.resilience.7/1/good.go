package daemon

// Budget: 40 ms CPU and 12 MB a run; measured with proc.Usage on the
// a 4-core test machine, 1 March 2026, interleaved with runs without the probe.
const every = time.Minute
