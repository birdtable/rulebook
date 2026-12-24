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
}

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
	for name, text := range map[string]string{
		"go.mod":            "module example.com/project\n\ngo 1.23\n",
		"tools/go.mod":      "module example.com/project\n\ngo 1.23\n",
		"bad/bad.go":        bad,
		"bad/bad_test.go":   badTest,
		"good/good.go":      "package good\n",
		"good/good_test.go": "package good\n\nimport \"testing\"\n\nfunc TestSum(t *testing.T) {\n\tif sum := 1 + 1; sum != 2 {\n\t\tt.Error(sum)\n\t}\n}\n",
	} {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return dir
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
