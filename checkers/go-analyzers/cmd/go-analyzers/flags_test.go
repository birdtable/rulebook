package main

import (
	"testing"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/barego"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/eventfamily"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/fixedfake"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/manageddouble"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/outboxpayload"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/permissionstring"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/reportfield"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/sharedexport"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/terminalquery"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/versionfield"
)

// TestAFlagSetWrongIsAnError: a flag that is half of a pair or malformed stops
// the run, so a project's mistake is never read as a clean tree.
func TestAFlagSetWrongIsAnError(t *testing.T) {
	for _, c := range []struct {
		analyzer *analysis.Analyzer
		set      map[string]string
	}{
		{barego.Analyzer, map[string]string{"owners": "run,"}},
		{eventfamily.Analyzer, map[string]string{"publish": "bus.Send:1"}},
		{eventfamily.Analyzer, map[string]string{"publish": "bus.Send:1,bus.Send:2", "families": "order"}},
		{reportfield.Analyzer, map[string]string{"decides": "peer.Report.State"}},
		{eventfamily.Analyzer, map[string]string{"publish": "bus.Send:1", "families": "order, billing"}},
		{outboxpayload.Analyzer, map[string]string{"contract": "events"}},
		{outboxpayload.Analyzer, map[string]string{"write": "outbox.Write:1", "contract": "events,"}},
		{permissionstring.Analyzer, map[string]string{"registry": "perm"}},
		{permissionstring.Analyzer, map[string]string{"checks": "auth.Require:1", "registry": " perm"}},
		{reportfield.Analyzer, map[string]string{"reports": "peer.Report"}},
		{reportfield.Analyzer, map[string]string{"deciding": "decide", "reports": "peer"}},
		{reportfield.Analyzer, map[string]string{"deciding": "decide", "reports": "peer.Report", "decides": "peer.State"}},
		{sharedexport.Analyzer, map[string]string{"exports": "have"}},
		{versionfield.Analyzer, map[string]string{"write": "store.Write"}},
		{manageddouble.Analyzer, map[string]string{"managed": "x.Store, y.Queue"}},
		{manageddouble.Analyzer, map[string]string{"managed": "Store"}},
		{fixedfake.Analyzer, map[string]string{"fakes": ""}},
		{terminalquery.Analyzer, map[string]string{"rendering": "example.com/project/internal/ui$,"}},
		{fixedfake.Analyzer, map[string]string{"fakes": "fake, stub"}},
	} {
		for name, value := range c.set {
			if err := c.analyzer.Flags.Set(name, value); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := c.analyzer.Run(&analysis.Pass{}); err == nil {
			t.Errorf("%s ran with %v", c.analyzer.Name, c.set)
		}
		for name := range c.set {
			if err := c.analyzer.Flags.Set(name, c.analyzer.Flags.Lookup(name).DefValue); err != nil {
				t.Fatal(err)
			}
		}
	}
}
