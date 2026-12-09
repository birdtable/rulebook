package plant

import (
	"context"
	"os"
	"os/exec"
	"testing"
)

func TestEnvNeverSet(t *testing.T) {
	cmd := exec.Command("git", "status") // want `inherits the test run's environment \(an Env never set\)`
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
}

func TestRunDirectly(t *testing.T) {
	if err := exec.CommandContext(context.Background(), "true").Run(); err != nil { // want `\(an Env never set\)`
		t.Fatal(err)
	}
}

func TestEnvironAppended(t *testing.T) {
	cmd := exec.Command("git", "status")
	cmd.Env = append(os.Environ(), "HOME="+t.TempDir()) // want `\(os.Environ\)`
	_ = cmd.Run()
}

func TestCmdEnviron(t *testing.T) {
	cmd := exec.Command("git", "status")
	cmd.Env = cmd.Environ() // want `\(Cmd.Environ\)`
	_ = cmd.Run()
}

func TestEnvSetToNil(t *testing.T) {
	cmd := exec.Command("true")
	cmd.Env = nil // want `\(an Env of nil\)`
	_ = cmd.Run()
}

func TestALiteral(t *testing.T) {
	cmd := &exec.Cmd{Path: "/bin/true", Env: os.Environ()} // want `\(os.Environ\)`
	_ = cmd.Run()
}

func TestAVar(t *testing.T) {
	var cmd = exec.Command("true") // want `\(an Env never set\)`
	_ = cmd.Run()
}
