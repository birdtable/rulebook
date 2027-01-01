// Package release_test holds the module to the way a project takes it: from
// the repository, at a release tag, as a tool of its tools/go.mod, run by
// go vet. A release carries the module at checkers/go-analyzers, so the
// fixture lays it there in a repository of its own, and git reads that
// repository wherever go asks for the public one.
package release_test

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

const (
	repository = "github.com/birdtable/rulebook"
	module     = repository + "/checkers/go-analyzers/v3"
	command    = module + "/cmd/go-analyzers"
)

// released is the version tagged as a module of a subfolder is, and plain the
// one tagged as if the module sat at the repository's root.
const (
	released = "v3.0.0"
	plain    = "v3.1.0"
)

func TestAProjectInstallsTheReleasedModuleAndGoVetRunsIt(t *testing.T) {
	env := environment(t, remote(t))
	consumer := project(t)

	out, err := run(consumer, env, "go", "get", "-modfile=tools/go.mod", "-tool", command+"@"+released)
	if err != nil {
		t.Fatalf("go get -tool at %s: %v\n%s", released, err, out)
	}
	// The go-vet plugin's sentence: go get -tool raises the go line of
	// tools/go.mod, here to the line the analyzers module states.
	want := goLine(t, filepath.Join("..", "go.mod"))
	if got := goLine(t, filepath.Join(consumer, "tools", "go.mod")); got != want {
		t.Errorf("tools/go.mod says go %s after the install, not the module's %s", got, want)
	}

	out, err = run(consumer, env, "go", "tool", "-modfile=tools/go.mod", "-n", "go-analyzers")
	if err != nil {
		t.Fatalf("go tool -n: %v\n%s", err, out)
	}
	vettool := "-vettool=" + strings.TrimSpace(out)

	out, err = run(consumer, env, "go", "vet", vettool, "./bad")
	if err == nil || !strings.Contains(out, "bad_test.go") {
		t.Errorf("go vet over the bad example: %v, and no finding in bad_test.go\n%s", err, out)
	}
	// One rule for each analyzer the built tool runs.
	for _, rule := range []string{
		"tests.admission.2", "tests.admission.4", "tests.flakes.4",
		"tests.isolation.1", "tests.isolation.4", "go.style.3",
	} {
		if !strings.Contains(out, rule) {
			t.Errorf("go vet over the bad example has no finding of %s\n%s", rule, out)
		}
	}
	out, err = run(consumer, env, "go", "vet", vettool, "./good")
	if err != nil {
		t.Errorf("go vet over the good example: %v\n%s", err, out)
	}

	// For a file that imports "C", go vet hands over cgo's copy in its work
	// folder, and the package's tests are not there.
	write(t, consumer, map[string]string{
		"testkit/testkit.go": "package testkit\n\nimport (\n\t\"os\"\n\t\"testing\"\n)\n\nfunc Main(m *testing.M) { os.Exit(m.Run()) }\n",
		"cgo/cgo.go":         "package cgo\n\nimport \"C\"\n\nfunc Start() {\n\t//rulebook:allow go.concurrency.2 it ends at once\n\tgo func() {}()\n}\n",
		"cgo/cgo_test.go":    "package cgo\n\nimport (\n\t\"testing\"\n\n\t\"example.com/project/testkit\"\n)\n\nfunc TestMain(m *testing.M) { testkit.Main(m) }\n",
	})
	// With no C compiler go leaves cgo off and the file out, and would pass.
	out, err = run(consumer, append(env, "CGO_ENABLED=1"), "go", "vet", vettool, "-leakcheck.helpers=example.com/project/testkit.Main", "./cgo")
	if err != nil {
		t.Errorf("go vet over a package of cgo files with its leak check: %v\n%s", err, out)
	}
}

// A run with package patterns reads the flags file beside go.mod, and its flags
// reach go vet: with no flag set the run says what it did not check and does not
// pass, and with the interface named the test double is a finding. The interface is declared in the package under test, and
// its double in the outside test package.
func TestTheFlagsOfTheFileReachGoVet(t *testing.T) {
	env := environment(t, remote(t))
	consumer := project(t)
	if out, err := run(consumer, env, "go", "get", "-modfile=tools/go.mod", "-tool", command+"@"+released); err != nil {
		t.Fatalf("go get -tool at %s: %v\n%s", released, err, out)
	}
	out, err := run(consumer, env, "go", "tool", "-modfile=tools/go.mod", "-n", "go-analyzers")
	if err != nil {
		t.Fatalf("go tool -n: %v\n%s", err, out)
	}
	program := strings.TrimSpace(out)
	const placed = "go-analyzers.json"
	write(t, consumer, map[string]string{
		"store/store.go":      "package store\n\ntype Store interface{ Put(string) }\n\nfunc Use(s Store) { s.Put(\"a\") }\n",
		"store/store_test.go": "package store_test\n\nimport (\n\t\"testing\"\n\n\t\"example.com/project/store\"\n)\n\ntype memory struct{ got string }\n\nfunc (m *memory) Put(s string) { m.got = s }\n\nfunc TestUse(t *testing.T) {\n\tm := &memory{}\n\tstore.Use(m)\n\tif m.got != \"a\" {\n\t\tt.Error(m.got)\n\t}\n}\n",
		placed:                `{"on": ["manageddouble"], "flags": {}}`,
	})
	out, err = run(consumer, env, program, "./store")
	if err == nil || !strings.Contains(out, "tests.doubles.3 checked nothing") || strings.Contains(out, "store_test.go") {
		t.Fatalf("with no flag: %v, want the rule named as not checked and no finding\n%s", err, out)
	}
	write(t, consumer, map[string]string{placed: everyFlag})
	if out, err := run(consumer, env, program, "./good"); err != nil {
		t.Errorf("a clean package with every flag set: %v\n%s", err, out)
	}
	write(t, consumer, map[string]string{placed: `{"on": ["manageddouble"], "flags": {"manageddouble.managed": "example.com/project/store.Store"}}`})
	out, err = run(consumer, env, program, "./store")
	if err == nil || !strings.Contains(out, "store_test.go") || !strings.Contains(out, "tests.doubles.3") {
		t.Errorf("with the flag of the file: %v, and no finding of tests.doubles.3\n%s", err, out)
	}

	// go vet runs what is on and nothing else: ./bad breaks the rules of other
	// analyzers, and passes until --config names a file that has one of them on.
	if out, err := run(consumer, env, program, "./bad"); err != nil {
		t.Errorf("an analyzer that is off ran: %v\n%s", err, out)
	}
	write(t, consumer, map[string]string{"other.json": `{"on": ["noassert"], "flags": {}}`})
	out, err = run(consumer, env, program, "--config", "other.json", "./bad")
	if err == nil || !strings.Contains(out, "tests.admission.2") || strings.Contains(out, "tests.flakes.4") {
		t.Errorf("with noassert alone on: %v, want its finding and no other\n%s", err, out)
	}
}

// everyFlag gives each rule that needs a flag a value of its form.
const everyFlag = `{"on": [
	"manageddouble", "eventfamily", "outboxpayload", "permissionstring", "reportfield",
	"sharedexport", "registrycall", "promptflag", "terminalquery", "statewriter", "writehandle",
	"versionfield"
], "flags": {
	"manageddouble.managed": "example.com/project/store.Store",
	"eventfamily.publish": "example.com/project/bus.Send:1", "eventfamily.families": "order",
	"outboxpayload.write": "example.com/project/outbox.Write:1", "outboxpayload.contract": "example.com/project/events",
	"permissionstring.checks": "example.com/project/auth.Require:1", "permissionstring.registry": "example.com/project/perm",
	"reportfield.deciding": "example.com/project/decide", "reportfield.reports": "example.com/project/peer.Report",
	"sharedexport.exports": "example.com/project/shared.Name",
	"registrycall.register": "example.com/project/registry.Add",
	"promptflag.prompts": "example.com/project/ask.Confirm:1",
	"terminalquery.rendering": "example.com/project/internal/ui$,example.com/project/internal/ui/",
	"statewriter.writers": "example.com/project/state.Path@example.com/project/write",
	"writehandle.handle": "example.com/project/store.Open", "writehandle.writers": "example.com/project",
	"versionfield.write": "example.com/project/store.Write:2"
}}`

// The negative control: a tag with no folder prefix is not a version of a
// module in a subfolder.
func TestAPlainVersionTagIsNoReleaseOfTheModule(t *testing.T) {
	env := environment(t, remote(t))
	consumer := project(t)

	out, err := run(consumer, env, "go", "get", "-modfile=tools/go.mod", "-tool", command+"@"+plain)
	if err == nil {
		t.Fatalf("go get -tool at the plain tag %s passed\n%s", plain, out)
	}
	if !strings.Contains(out, "does not contain package") && !strings.Contains(out, "unknown revision") {
		t.Errorf("go get -tool at %s failed, but not for want of a release\n%s", plain, out)
	}
}

// remote is a bare repository that holds this module where a release does,
// tagged released with the folder prefix and plain without it.
func remote(t *testing.T) string {
	t.Helper()
	work, bare := t.TempDir(), filepath.Join(t.TempDir(), "rulebook.git")
	if err := os.CopyFS(filepath.Join(work, "checkers", "go-analyzers"), os.DirFS("..")); err != nil {
		t.Fatal(err)
	}
	env := []string{"PATH=" + os.Getenv("PATH"), "HOME=" + t.TempDir(), "GIT_CONFIG_NOSYSTEM=1"}
	for _, args := range [][]string{
		{"init", "--quiet", "--initial-branch=main"},
		{"add", "--all"},
		{"-c", "user.name=fixture", "-c", "user.email=fixture@example.com", "commit", "--quiet", "--message=release"},
		{"tag", "checkers/go-analyzers/" + released},
		{"tag", plain},
		{"clone", "--quiet", "--bare", ".", bare},
	} {
		if out, err := run(work, env, "git", args...); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	return bare
}

// environment is what the project's go runs see: a home whose git reads bare
// for the public repository, and a module cache of their own, so the module
// under test comes from bare alone. GOPRIVATE sends it there directly. The
// modules it needs come from the cache this run already filled and verified,
// and from nowhere else: a module that cache lacks fails the test.
func environment(t *testing.T, bare string) []string {
	t.Helper()
	home := t.TempDir()
	config := "[url \"file://" + filepath.ToSlash(bare) + "\"]\n\tinsteadOf = https://" + repository + "\n"
	if err := os.WriteFile(filepath.Join(home, ".gitconfig"), []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	outer := []string{"PATH=" + os.Getenv("PATH"), "HOME=" + os.Getenv("HOME"), "GOPATH=" + os.Getenv("GOPATH"),
		"GOMODCACHE=" + os.Getenv("GOMODCACHE"), "GOTOOLCHAIN=local"}
	cache, err := run(".", outer, "go", "env", "GOMODCACHE")
	if err != nil {
		t.Fatalf("go env GOMODCACHE: %v\n%s", err, cache)
	}
	return []string{
		"PATH=" + os.Getenv("PATH"),
		"HOME=" + home,
		"TMPDIR=" + t.TempDir(),
		"GIT_CONFIG_NOSYSTEM=1",
		"GOPATH=" + t.TempDir(),
		"GOMODCACHE=" + t.TempDir(),
		"GOCACHE=" + t.TempDir(),
		// The module cache is removed with the test's folders, so it is left writable.
		"GOFLAGS=-modcacherw",
		"GOTOOLCHAIN=local",
		"GOWORK=off",
		"GOPRIVATE=" + repository,
		"GOPROXY=file://" + filepath.ToSlash(filepath.Join(strings.TrimSpace(cache), "cache", "download")),
		"GOSUMDB=off",
	}
}

// bad breaks the rule of each analyzer once, and badTest is its test file.
const (
	bad = `package bad

func Double(n int) int { return n * 2 }

func twice(n int) int { return Double(n) }
`
	badTest = `package bad

import (
	"net"
	"os/exec"
	"testing"
	"time"
)

func TestNothing(t *testing.T) {
	t.Log(twice(1))
}

func TestTheSameCall(t *testing.T) {
	if Double(2) != Double(2) {
		t.Error("differs")
	}
}

func TestTheClock(t *testing.T) {
	start := time.Now()
	if time.Since(start) > time.Second {
		t.Error("slow")
	}
}

func TestTheEnvironment(t *testing.T) {
	if err := exec.Command("true").Run(); err != nil {
		t.Error(err)
	}
}

func TestAPort(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:8080")
	if err != nil {
		t.Fatal(err)
	}
	l.Close()
}
`
)

// project is a module that keeps its tools in tools/go.mod, with a package
// that breaks each rule and one whose test asserts.
func project(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	write(t, dir, map[string]string{
		"go.mod":            "module example.com/project\n\ngo 1.23\n",
		"tools/go.mod":      "module example.com/project\n\ngo 1.23\n",
		"bad/bad.go":        bad,
		"bad/bad_test.go":   badTest,
		"good/good.go":      "package good\n",
		"good/good_test.go": "package good\n\nimport \"testing\"\n\nfunc TestSum(t *testing.T) {\n\tif sum := 1 + 1; sum != 2 {\n\t\tt.Error(sum)\n\t}\n}\n",
	})
	return dir
}

// write makes each file of files below dir, by its slash path.
func write(t *testing.T, dir string, files map[string]string) {
	t.Helper()
	for name, text := range files {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

var goDirective = regexp.MustCompile(`(?m)^go (\S+)$`)

// goLine is the version the go line of the go.mod at file states.
func goLine(t *testing.T, file string) string {
	t.Helper()
	text, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	found := goDirective.FindSubmatch(text)
	if found == nil {
		t.Fatalf("%s has no go line", file)
	}
	return string(found[1])
}

// run runs name in dir with env alone, and returns what it printed.
func run(dir string, env []string, name string, args ...string) (string, error) {
	cmd := exec.Command(name, args...)
	cmd.Dir = dir
	cmd.Env = env
	out, err := cmd.CombinedOutput()
	return string(out), err
}
