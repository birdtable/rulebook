// Package registers holds every library register, docs/registers/*/libraries.yaml,
// to a strict parse: gragas reads a release's registers that way, so a register
// that does not parse here breaks its readers when they move to the release.
package registers

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"go.yaml.in/yaml/v3"
)

// parseStrict refuses what gragas's strict reader refuses: a document that is
// not YAML, a second document, an anchor, an alias, a merge key, an explicit
// tag and a key written twice in one mapping.
func parseStrict(data []byte) error {
	dec := yaml.NewDecoder(bytes.NewReader(data))
	var doc yaml.Node
	if err := dec.Decode(&doc); err != nil {
		if errors.Is(err, io.EOF) {
			return errors.New("the file holds no document")
		}
		return err
	}
	var next yaml.Node
	if err := dec.Decode(&next); !errors.Is(err, io.EOF) {
		return errors.New("the file holds more than one document")
	}
	return plain(&doc)
}

func plain(n *yaml.Node) error {
	switch {
	case n.Kind == yaml.AliasNode:
		return fmt.Errorf("line %d: an alias", n.Line)
	case n.Anchor != "":
		return fmt.Errorf("line %d: an anchor", n.Line)
	case n.Tag == "!!merge":
		return fmt.Errorf("line %d: a merge key", n.Line)
	case n.Style&yaml.TaggedStyle != 0:
		return fmt.Errorf("line %d: an explicit tag", n.Line)
	}
	seen := map[string]int{}
	for i, c := range n.Content {
		if err := plain(c); err != nil {
			return err
		}
		if n.Kind != yaml.MappingNode || i%2 != 0 || c.Kind != yaml.ScalarNode {
			continue
		}
		if first, again := seen[c.Value]; again {
			return fmt.Errorf("line %d: the key %s is written again, first at line %d", c.Line, c.Value, first)
		}
		seen[c.Value] = c.Line
	}
	return nil
}

func TestEveryRegisterParsesStrictly(t *testing.T) {
	files, err := filepath.Glob("../../../docs/registers/*/libraries.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if len(files) == 0 {
		t.Fatal("no register found, so nothing was checked")
	}
	for _, file := range files {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if err := parseStrict(data); err != nil {
			t.Errorf("%s: %v", strings.TrimPrefix(file, "../../../"), err)
		}
	}
}

func TestAPlantedBadRegisterIsRefused(t *testing.T) {
	plants := map[string]struct{ register, want string }{
		"a colon and a space in a plain value": {"libraries:\n  - job: sign in: discover\n", "mapping values are not allowed"},
		"text after a flow list":               {"libraries:\n  - job: [a] b\n", "did not find expected key"},
		"a key written twice":                  {"libraries:\n  - key: a\n    key: b\n", "written again"},
		"an anchor":                            {"libraries: &all []\n", "an anchor"},
		"an explicit tag":                      {"libraries: !!str x\n", "an explicit tag"},
		"a second document":                    {"libraries: []\n---\nlibraries: []\n", "more than one document"},
		"an empty file":                        {"", "no document"},
	}
	for name, plant := range plants {
		err := parseStrict([]byte(plant.register))
		if err == nil || !strings.Contains(err.Error(), plant.want) {
			t.Errorf("%s: got %v, want an error holding %q", name, err, plant.want)
		}
	}
}

func TestACleanRegisterIsAccepted(t *testing.T) {
	control := "libraries:\n  - key: oidc\n    job: \"sign in: discover the provider\"\n    use: {module: example.org/m, version: v1.0.0}\n"
	if err := parseStrict([]byte(control)); err != nil {
		t.Errorf("the control is refused: %v", err)
	}
}
