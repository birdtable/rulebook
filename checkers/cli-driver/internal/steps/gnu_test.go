package steps

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/birdtable/go-proc/proc"
)

func TestGNUsProgramIsTakenWhereAnotherHasItsName(t *testing.T) {
	const gnu, other = "cat (GNU coreutils) 9.5", "cat (uutils coreutils) 0.10.0"
	for _, c := range []struct {
		name       string
		files      map[string]string
		file, want string
	}{
		{name: "its own name", files: map[string]string{"cat": gnu}, file: "cat", want: "9.5"},
		{name: "beside another", files: map[string]string{"cat": other, "gnucat": gnu}, file: "gnucat", want: "9.5"},
		{name: "under gnu alone", files: map[string]string{"gnucat": gnu}, file: "gnucat", want: "9.5"},
		{name: "no GNU one", files: map[string]string{"cat": other}},
		{name: "none"},
	} {
		t.Run(c.name, func(t *testing.T) {
			dir := t.TempDir()
			for file, line := range c.files {
				script := "#!/bin/sh\necho '" + line + "'\n"
				if err := os.WriteFile(filepath.Join(dir, file), []byte(script), 0o700); err != nil {
					t.Fatal(err)
				}
			}
			t.Setenv("PATH", dir)
			program := proc.Cmd{Dir: dir, Env: []string{"PATH=" + dir}, Timeout: time.Minute, MaxOutput: MaxOutput}
			got, err := findGNU(context.Background(), program, "cat", "coreutils")
			if c.want == "" {
				if err == nil {
					t.Fatalf("found %+v", got)
				}
				return
			}
			if err != nil || got != (gnuFound{filepath.Join(dir, c.file), c.want}) {
				t.Fatalf("found %+v, %v", got, err)
			}
		})
	}
}
