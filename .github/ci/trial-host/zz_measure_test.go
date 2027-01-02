package plugin

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
	"github.com/tetratelabs/wazero/experimental"
)

// graph is a module's direct calls by function index, a call site each, which
// functions call through a table, and each body's bytes and bulk instructions.
type graph struct {
	to       map[int][]int
	indirect map[int]bool
	size     map[int]int
	bulk     map[int]int
	all      []int
}

func graphOf(t *testing.T, wasm []byte) graph {
	g := graph{to: map[int][]int{}, indirect: map[int]bool{}, size: map[int]int{}, bulk: map[int]int{}}
	at := 0
	zzFunc = func(i int) { at = i; g.all = append(g.all, i) }
	zzOwn = func(i, size, bulk int) { g.size[i], g.bulk[i] = size, bulk }
	zzCall = func(op byte, b []byte) {
		if op == 0x11 {
			g.indirect[at] = true
			return
		}
		n, _ := binary.Uvarint(b)
		g.to[at] = append(g.to[at], int(n))
	}
	defer func() { zzFunc, zzCall, zzOwn = nil, nil, nil }()
	if _, err := withinFrameLimit(wasm, FrameLimit); err != nil {
		t.Fatal(err)
	}
	return g
}

// since is what a function's call can do before the next listened one: the
// frames it stacks and the bytes of code it runs outside a loop.
type since struct{ frames, work int }

// listenedTo is, by function index, the frames each listened function adds to
// the depth: itself and the highest stack of unlistened ones above it. It
// listens to each caller through a table and each target of a back edge, so to
// one function at least of every cycle; to each with a bulk instruction; and to
// each whose call could stack more than tall frames or run more than work
// bytes before another check. Where timed is not set, something else ends a call
// in time, and cycles and frames alone count. first is the most an unlistened
// function called from outside stacks.
func (g graph) listenedTo(tall, work int, timed bool) (weight map[int]int, first int) {
	weight = map[int]int{}
	did := map[int]since{}
	state := map[int]int{}
	var walk func(int)
	walk = func(i int) {
		state[i] = 1
		if g.indirect[i] || timed && g.bulk[i] > 0 {
			weight[i] = 1
		}
		own := since{work: g.size[i]}
		for _, j := range g.to[i] {
			if state[j] == 0 {
				walk(j)
			}
			if state[j] == 1 {
				weight[j] = 1
			}
			if weight[j] > 0 {
				continue
			}
			own.frames = max(own.frames, did[j].frames)
			own.work += did[j].work
		}
		own.frames++
		if own.frames > tall || timed && own.work > work {
			weight[i] = 1
		}
		if weight[i] > 0 {
			weight[i] = own.frames
		}
		did[i] = own
		state[i] = 2
	}
	for _, i := range g.all {
		if state[i] == 0 {
			walk(i)
		}
	}
	for _, i := range g.all {
		if weight[i] == 0 {
			first = max(first, did[i].frames)
		}
	}
	return weight, first
}

// every sets one listener on every function.
type every struct{ l experimental.FunctionListener }

func (e every) NewFunctionListener(api.FunctionDefinition) experimental.FunctionListener { return e.l }

var most int

// weighed is stopped, but adds its function's weight.
type weighed struct {
	stopped
	by int
}

func (w weighed) Before(ctx context.Context, mod api.Module, _ api.FunctionDefinition, _ []uint64, _ experimental.StackIterator) {
	endClosed(mod)
	depth, ok := ctx.Value(depthKey{}).(*int)
	if !ok {
		panic(errUncounted)
	}
	if *depth += w.by; *depth > deepest {
		panic(errTooDeep)
	}
	most = max(most, *depth)
}

func (w weighed) After(ctx context.Context, mod api.Module, _ api.FunctionDefinition, _ []uint64) {
	endClosed(mod)
	if depth, ok := ctx.Value(depthKey{}).(*int); ok {
		*depth -= w.by
	}
}

// chosen listens to the functions that have a weight.
type chosen map[int]int

func (c chosen) NewFunctionListener(d api.FunctionDefinition) experimental.FunctionListener {
	if by, ok := c[int(d.Index())]; ok {
		return weighed{by: by}
	}
	return nil
}

func TestZZMeasure(t *testing.T) {
	wasm, err := os.ReadFile("zz-eslint.wasm")
	if err != nil {
		t.Fatal(err)
	}
	reqs, err := filepath.Glob("zz-req-*.json")
	if err != nil || len(reqs) == 0 {
		t.Fatal("no requests", err)
	}
	fmt.Println(runtime.GOOS, runtime.GOARCH, "processors", runtime.NumCPU())
	g := graphOf(t, wasm)
	pick := func(tall, work int, timed bool) chosen {
		start := time.Now()
		weight, first := g.listenedTo(tall, work, timed)
		heavy := 0
		for _, w := range weight {
			heavy = max(heavy, w)
		}
		fmt.Printf("at most %d frames and %d bytes between checks (time counted: %t): %d of %d functions listened, heaviest %d, first %d, chosen in %s\n",
			tall, work, timed, len(weight), len(g.all), heavy, first, time.Since(start).Round(time.Microsecond))
		return weight
	}
	b, cycles := pick(8, 1<<14, true), pick(8, 0, false)
	noClose := func() wazero.RuntimeConfig { return compilerConfig().WithCloseOnContextDone(false) }
	want := map[string][32]byte{}
	for _, v := range []struct {
		name   string
		config func() wazero.RuntimeConfig
		listen experimental.FunctionListenerFactory
	}{
		{"1 as now", compilerConfig, every{stopped{}}},
		{"2 end alone", compilerConfig, nil},
		{"3 chosen 16K, and end", compilerConfig, b},
		{"4 chosen 16K, no end", noClose, b},
		{"4 cycles, no end", noClose, cycles},
		{"5 neither", noClose, nil},
	} {
		ctx := context.Background()
		rt, err := started(ctx, v.config)
		if err != nil {
			t.Fatal(err)
		}
		under := ctx
		if v.listen != nil {
			under = experimental.WithFunctionListenerFactory(ctx, v.listen)
		}
		start := time.Now()
		cm, err := rt.CompileModule(experimental.WithCompilationWorkers(under, compileWorkers), wasm)
		if err != nil {
			t.Fatal(err)
		}
		fmt.Printf("%-24s compile %6d ms\n", v.name, time.Since(start).Milliseconds())
		for _, name := range reqs {
			req, err := os.ReadFile(name)
			if err != nil {
				t.Fatal(err)
			}
			most = 0
			best := time.Hour
			for range 3 {
				start = time.Now()
				out, err := run(ctx, callsWithin(0), rt, cm, 0, input{stdin: req, say: func(s string) string { return s }})
				if err != nil {
					t.Fatal(name, err)
				}
				best = min(best, time.Since(start))
				sum := sha256.Sum256(out)
				if was, ok := want[name]; ok && was != sum {
					t.Fatal(v.name, name, "another answer")
				}
				want[name] = sum
			}
			fmt.Printf("%-24s %-32s %6d ms  depth %d\n", v.name, name, best.Milliseconds(), most)
		}
		_ = rt.Close(ctx)
	}
}
