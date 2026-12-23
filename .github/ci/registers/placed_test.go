package registers

import (
	"encoding/json"
	"os"
	"regexp"
	"slices"
	"testing"
)

// The texts that name the file the golangci-lint plugin places. A leading dot is another file, so golangci.yml and .golangci.yml are two names.

var placedTexts = []string{"docs/tools/golangci-lint.md"}

var placedName = regexp.MustCompile(`(?:^|[^.A-Za-z0-9_-])(\.?golangci\.(?:json|ya?ml|toml))\b`)

// otherNames is each name of a placed file in text that is not one the manifest places.
func otherNames(text string, place []string) (named int, other []string) {
	for _, m := range placedName.FindAllStringSubmatch(text, -1) {
		named++
		if !slices.Contains(place, m[1]) {
			other = append(other, m[1])
		}
	}
	return named, other
}

// pinnedPlace is the files the manifest of the locked golangci-lint places.
func pinnedPlace(t *testing.T) []string {
	t.Helper()
	read := func(path string, into any) {
		data, err := os.ReadFile("../../../" + path)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(data, into); err != nil {
			t.Fatalf("%s: %v", path, err)
		}
	}
	var lock struct {
		Plugins []struct{ Name, Version string }
	}
	read("plugins/lock.json", &lock)
	for _, p := range lock.Plugins {
		if p.Name != "golangci-lint" {
			continue
		}
		var manifest struct{ Place []string }
		read("plugins/golangci-lint/"+p.Version+"/plugin.json", &manifest)
		if len(manifest.Place) == 0 {
			t.Fatal("the pinned golangci-lint places no file, so nothing was checked")
		}
		return manifest.Place
	}
	t.Fatal("plugins/lock.json holds no golangci-lint, so nothing was checked")
	return nil
}

func TestTextsNameThePlacedFile(t *testing.T) {
	place := pinnedPlace(t)
	for _, path := range placedTexts {
		data, err := os.ReadFile("../../../" + path)
		if err != nil {
			t.Fatal(err)
		}
		named, other := otherNames(string(data), place)
		if named == 0 {
			t.Errorf("%s names no placed file, so nothing was checked there", path)
		}
		if len(other) != 0 {
			t.Errorf("%s names %v, and the pinned golangci-lint places %v", path, other, place)
		}
	}
}

func TestOtherNamesPlant(t *testing.T) {
	place := []string{".golangci.yml"}
	if _, other := otherNames("run --config golangci.json", place); !slices.Equal(other, []string{"golangci.json"}) {
		t.Errorf("a planted golangci.json gave %v", other)
	}
	if named, other := otherNames("`golangci.yml` beside `.golangci.yml`.", place); named != 2 || !slices.Equal(other, []string{"golangci.yml"}) {
		t.Errorf("the control gave %d names and %v", named, other)
	}
}
