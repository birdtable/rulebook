// Command go-analyzers is the rulebook's Go analyzers as a vet tool:
//
//	go build -o go-analyzers ./cmd/go-analyzers
//	go-analyzers ./...
//
// Called with package patterns it starts go vet with itself as the tool, and
// runs the analyzers that go-analyzers.json names, with its flags: the file
// beside go.mod in the folder it is run from, or the one --config names.
// Each analyzer holds one rule, and its message names the rule and what to
// use instead. As go vet's tool it reads the package go vet hands it, and
// nothing else: no network and no file outside that package's folder.
package main

import (
	"os"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/unitchecker"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/barego"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/bodycap"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/eventfamily"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/fixedfake"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/fixedport"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/forward"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/leakcheck"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/manageddouble"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/moveflush"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/noassert"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/outboxpayload"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/permissionstring"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/promptflag"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/registrycall"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/reportfield"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/selectinsert"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/selfexpect"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/sharedexport"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/statewriter"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/terminalquery"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/testenv"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/versionfield"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/wallclock"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/writehandle"
)

// analyzers is what the tool runs, each beside its rule.
var analyzers = []*analysis.Analyzer{
	noassert.Analyzer,         // tests.admission.2
	selfexpect.Analyzer,       // tests.admission.4
	wallclock.Analyzer,        // tests.flakes.4
	testenv.Analyzer,          // tests.isolation.1
	fixedport.Analyzer,        // tests.isolation.4
	forward.Analyzer,          // go.style.3
	leakcheck.Analyzer,        // go.concurrency.6
	fixedfake.Analyzer,        // tests.doubles.4
	manageddouble.Analyzer,    // tests.doubles.3
	barego.Analyzer,           // go.concurrency.2
	eventfamily.Analyzer,      // service.events.3
	outboxpayload.Analyzer,    // service.outbox.6
	permissionstring.Analyzer, // service.outbound.1
	reportfield.Analyzer,      // arch.ports.19
	sharedexport.Analyzer,     // arch.shared.15
	registrycall.Analyzer,     // arch.ports.16
	promptflag.Analyzer,       // cli.environment.14
	terminalquery.Analyzer,    // cli.environment.3
	statewriter.Analyzer,      // daemon.units.4
	moveflush.Analyzer,        // store.state-files.4
	writehandle.Analyzer,      // arch.ports.14
	versionfield.Analyzer,     // store.schemas.2
	selectinsert.Analyzer,     // postgres.schema.3
	bodycap.Analyzer,          // daemon.resilience.1
}

func main() {
	if asked(os.Args[1:]) {
		os.Exit(vet(os.Args[1:], os.Stdout, os.Stderr))
	}
	unitchecker.Main(analyzers...)
}
