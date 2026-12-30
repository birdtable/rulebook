package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"regexp"
	"slices"
	"strings"

	"golang.org/x/mod/module"
)

// placed is go-analyzers.json, the one file the program reads: the tool
// line of the build that runs, which this program has no use for, the analyzers
// that are on, and their flags by the name `go vet` takes each by,
// <analyzer>.<flag>.
//
// The go-vet plugin reads a file of this form by the same rules, and both tests
// hold the same rows.

// word is an analyzer's or a flag's name: no dot, no `=` and no space, so a
// flag's name reads one way.
var word = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_-]*$`)

// vetsOwn is each flag `go vet` takes itself, also those `go help` leaves out. An analyzer of such a name would be
// read as that flag: `-n=true` is a dry run, green with nothing checked, and
// `-vettool` replaces what runs.
var vetsOwn = strings.Fields(`C V a asan asmflags buildmode buildvcs c compiler cover covermode coverpkg
	diff fix flags gccgoflags gcflags installsuffix json ldflags linkshared mod modcacherw modfile msan n
	overlay p pgo pkgdir race tags toolexec trimpath v vettool work x
	all source debug-actiongraph debug-runtime-trace debug-trace`)

// parsePlaced is what text asks of `go vet`: -<analyzer>=true for each one that
// is on, so no other runs, then the flags, each part in one order. A key it does
// not know, one given twice or in another letter case, and anything after the
// value are refused.
func parsePlaced(text string) ([]string, error) {
	var on []string
	var flags map[string]string
	dec := json.NewDecoder(strings.NewReader(text))
	err := object(dec, func(key string) error {
		switch key {
		case "build":
			var build string
			if err := str(dec, &build); err != nil {
				return err
			}
			if build != "" && module.CheckImportPath(build) != nil {
				return fmt.Errorf("build %q is not an import path", build)
			}
			return nil
		case "on":
			var err error
			on, err = names(dec)
			return err
		case "flags":
			flags = map[string]string{}
			return object(dec, func(name string) error {
				analyzer, flag, ok := strings.Cut(name, ".")
				if !ok || !word.MatchString(analyzer) || !word.MatchString(flag) {
					return fmt.Errorf("it holds %q, which is no <analyzer>.<flag>", name)
				}
				if slices.Contains(vetsOwn, analyzer) {
					return fmt.Errorf("the flag %s: %s is a flag of go vet", name, analyzer)
				}
				var value string
				if err := str(dec, &value); err != nil {
					return err
				}
				if value == "" {
					return fmt.Errorf("the flag %s is empty: leave it out", name)
				}
				flags[name] = value
				return nil
			})
		}
		return fmt.Errorf("it has no key %q: it holds build, on and flags", key)
	})
	if err != nil {
		return nil, err
	}
	if on == nil {
		return nil, errors.New("it has no on key")
	}
	if flags == nil {
		return nil, errors.New("it has no flags key")
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return nil, errors.New("more than one value")
	}
	out := []string{}
	for _, name := range slices.Sorted(slices.Values(on)) {
		out = append(out, "-"+name+"=true")
	}
	for _, name := range slices.Sorted(maps.Keys(flags)) {
		analyzer, _, _ := strings.Cut(name, ".")
		if !slices.Contains(on, analyzer) {
			return nil, fmt.Errorf("the flag %s: %s is not in on", name, analyzer)
		}
		out = append(out, "-"+name+"="+flags[name])
	}
	return out, nil
}

// names reads the list of the analyzers that are on: at least one, each once.
func names(dec *json.Decoder) ([]string, error) {
	if t, err := dec.Token(); err != nil || t != json.Delim('[') {
		return nil, errors.New("on: a list is wanted")
	}
	var on []string
	for dec.More() {
		var name string
		if err := str(dec, &name); err != nil {
			return nil, err
		}
		switch {
		case !word.MatchString(name):
			return nil, fmt.Errorf("on holds %q, which is no analyzer's name", name)
		case slices.Contains(vetsOwn, name):
			return nil, fmt.Errorf("on holds %s, which is a flag of go vet", name)
		case slices.Contains(on, name):
			return nil, fmt.Errorf("on: %s is given twice", name)
		}
		on = append(on, name)
	}
	if _, err := dec.Token(); err != nil {
		return nil, err
	}
	if len(on) == 0 {
		return nil, errors.New("on is empty")
	}
	return on, nil
}

// object reads one JSON object, handing each key to member, which reads its
// value. A key given twice is refused.
func object(dec *json.Decoder, member func(string) error) error {
	if t, err := dec.Token(); err != nil || t != json.Delim('{') {
		return errors.New("an object is wanted")
	}
	seen := map[string]bool{}
	for dec.More() {
		t, err := dec.Token()
		if err != nil {
			return err
		}
		key, _ := t.(string)
		if seen[key] {
			return fmt.Errorf("the key %q is given twice", key)
		}
		seen[key] = true
		if err := member(key); err != nil {
			return err
		}
	}
	_, err := dec.Token()
	return err
}

// str reads one string: a null is none.
func str(dec *json.Decoder, into *string) error {
	t, err := dec.Token()
	if err != nil {
		return err
	}
	if t == nil {
		return errors.New("a string is wanted, not null")
	}
	s, ok := t.(string)
	if !ok {
		return fmt.Errorf("a string is wanted, not %v", t)
	}
	*into = s
	return nil
}
