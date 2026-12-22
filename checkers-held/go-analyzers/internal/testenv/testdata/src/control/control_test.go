package control

import (
	"os/exec"
	"testing"
)

// isolated is the package's isolate helper: its own home and temp folder.
func isolated(t *testing.T) []string {
	home := t.TempDir()
	return []string{"HOME=" + home, "TMPDIR=" + home, "PATH=/usr/bin:/bin"}
}

func TestEnvFromTheHelper(t *testing.T) {
	cmd := exec.Command("git", "status")
	cmd.Env = isolated(t)
	_ = cmd.Run()
}

func TestHandedToAHelper(t *testing.T) {
	cmd := exec.Command("git", "status")
	run(t, cmd)
}

func run(t *testing.T, cmd *exec.Cmd) {
	cmd.Env = isolated(t)
	_ = cmd.Run()
}

// command returns the Cmd: its caller sets the Env.
func command(name string) *exec.Cmd {
	cmd := exec.Command(name)
	return cmd
}

func TestALiteralWithItsOwnEnv(t *testing.T) {
	cmd := &exec.Cmd{Path: "/bin/true", Env: isolated(t)}
	_ = cmd.Run()
}

func TestTheHelpersEnvThroughAVariable(t *testing.T) {
	env := isolated(t)
	env = append(env, "LANG=C")
	cmd := exec.Command("true")
	cmd.Env = env
	_ = cmd.Run()
	lit := &exec.Cmd{Path: "/bin/true", Env: env}
	_ = lit.Run()
}

func TestMarked(t *testing.T) {
	//rulebook:allow tests.isolation.1 checks the parent's own PATH lookup on purpose
	cmd := exec.Command("true")
	_ = cmd.Run()
	_ = command
}
