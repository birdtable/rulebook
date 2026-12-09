package plant

import (
	"fmt"
	"io"
	"os"
)

func readFile(name string) ([]byte, error) { // want `readFile only forwards to os.ReadFile`
	return os.ReadFile(name)
}

func say(format string, args ...any) { // want `say only forwards to log`
	log(format, args...)
}

func log(format string, args ...any) { fmt.Printf(format, args...) }

type reader struct{ r io.Reader } // want `every method of reader \(2\) only forwards a call of the same signature`

func (w reader) Read(p []byte) (int, error) { return w.r.Read(p) }

func (w *reader) Close() error { return closeIt() }

func closeIt() error { return nil }
