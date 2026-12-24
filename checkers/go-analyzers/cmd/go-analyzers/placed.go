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
// line of the build that runs, which this program has no use for, and the flags
// by the name `go vet` takes each by, <analyzer>.<flag>.
//
// The go-vet plugin reads a file of this form by the same rules, and both tests
// hold the same rows.

// word is an analyzer's or a flag's name: no dot, no `=` and no space, so a
// flag's name reads one way.
var word = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_-]*$`)

// parsePlaced is the flags of text as `go vet` takes them, in one order. A key
// it does not know, one given twice or in another letter case, and anything
// after the value are refused.
func parsePlaced(text string) ([]string, error) {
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
		case "flags":
			flags = map[string]string{}
			return object(dec, func(name string) error {
				analyzer, flag, ok := strings.Cut(name, ".")
				if !ok || !word.MatchString(analyzer) || !word.MatchString(flag) {
					return fmt.Errorf("it holds %q, which is no <analyzer>.<flag>", name)
				}
				var value string
				if err := str(dec, &value); err != nil {
					return err
				}
				flags[name] = value
				return nil
			})
		}
		return fmt.Errorf("it has no key %q: it holds build and flags", key)
	})
	if err != nil {
		return nil, err
	}
	if flags == nil {
		return nil, errors.New("it has no flags key")
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return nil, errors.New("more than one value")
	}
	out := []string{}
	for _, name := range slices.Sorted(maps.Keys(flags)) {
		out = append(out, "-"+name+"="+flags[name])
	}
	return out, nil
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
		return errors.New("a string is wanted: null is not taken before a gragas that asks for a waiver of it")
	}
	s, ok := t.(string)
	if !ok {
		return fmt.Errorf("a string is wanted, not %v", t)
	}
	*into = s
	return nil
}
