package control

import (
	"fmt"
	"io"
	"os"
	"strconv"
)

func main() { run() }

func run() {}

// Deprecated: call os.ReadFile.
func ReadFile(name string) ([]byte, error) { return os.ReadFile(name) }

// atoi converts: its result is not the call's.
func atoi(s string) int {
	n, _ := strconv.Atoi(s)
	return n
}

// swap does not forward its parameters in order.
func swap(a, b string) string { return join(b, a) }

func join(a, b string) string { return a + b }

// fixed forwards a constant, not its parameter.
func fixed(_ string) string { return join("a", "b") }

//rulebook:allow go.style.3 the one place the program reaches the file system
func open(name string) (*os.File, error) { return os.Open(name) }

// counting does work in one method, so it is not a pass-through.
type counting struct {
	r io.Reader
	n int
}

func (c *counting) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	c.n += n
	return n, err
}

func (c *counting) Close() error { return closeIt() }

func closeIt() error { return nil }

// loop calls itself.
func loop(n int) int { return loop(n) }

var _ = fmt.Sprint(atoi, swap, fixed, open, loop)

type registry struct{ names []any }

func register[T any](r *registry) {
	var none T
	r.names = append(r.names, none)
}

// registerCount fixes the type, so it does more than forward.
func registerCount(r *registry) { register[int](r) }
