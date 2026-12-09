// Command go-analyzers is the rulebook's Go analyzers as a vet tool:
//
//	go build -o go-analyzers ./cmd/go-analyzers
//	go vet -vettool=$PWD/go-analyzers ./...
//
// Each analyzer holds one rule, and its message names the rule and what to
// use instead. The tool reads the package go vet hands it, and nothing else:
// no network and no file outside that package.
package main

import (
	"golang.org/x/tools/go/analysis/unitchecker"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/fixedport"
	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/forward"
	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/noassert"
	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/selfexpect"
	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/testenv"
	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/wallclock"
)

func main() {
	unitchecker.Main(
		noassert.Analyzer,   // tests.admission.2
		selfexpect.Analyzer, // tests.admission.4
		wallclock.Analyzer,  // tests.flakes.4
		testenv.Analyzer,    // tests.isolation.1
		fixedport.Analyzer,  // tests.isolation.4
		forward.Analyzer,    // go.style.3
	)
}
