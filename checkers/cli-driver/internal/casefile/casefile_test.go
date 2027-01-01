package casefile_test

import (
	"reflect"
	"strings"
	"testing"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
)

const good = `{"format":1,"tool":"shelf","version":"1.0.0","args":["keep"],"env":{"TERM":"dumb","COLUMNS":"80"},"seconds":30}`

func TestReadTakesAWholeCase(t *testing.T) {
	got, err := casefile.Read([]byte(good))
	if err != nil {
		t.Fatal(err)
	}
	want := casefile.Case{
		Format: 1, Tool: "shelf", Version: "1.0.0", Args: []string{"keep"},
		Env: map[string]string{"TERM": "dumb", "COLUMNS": "80"}, Seconds: 30,
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Read = %+v, want %+v", got, want)
	}
}

func TestReadTakesTheFilesOfACase(t *testing.T) {
	text := strings.Replace(good, `"seconds":30`,
		`"seconds":30,"files":[{"path":"config/shelf/config","content":"a = 1\n","mode":"000"},{"path":"home/.shelfrc"}]`, 1)
	got, err := casefile.Read([]byte(text))
	if err != nil {
		t.Fatal(err)
	}
	want := []casefile.File{{Path: "config/shelf/config", Content: "a = 1\n", Mode: "000"}, {Path: "home/.shelfrc"}}
	if !reflect.DeepEqual(got.Files, want) {
		t.Errorf("Files = %+v, want %+v", got.Files, want)
	}
}

func TestReadRefusesFiles(t *testing.T) {
	for name, tt := range map[string]struct{ files, want string }{
		"a path out of the folder": {`{"path":"work/../../a"}`, "clean path"},
		"a path from the root":     {`{"path":"/etc/a"}`, "clean path"},
		"a path that is not clean": {`{"path":"work//a"}`, "clean path"},
		"another folder":           {`{"path":"other/a"}`, "clean path"},
		"a folder of the case":     {`{"path":"home"}`, "clean path"},
		"no path":                  {`{"content":"a"}`, "clean path"},
		"a control character":      {`{"path":"work/a\u0007"}`, "clean path"},
		"a large content":          {`{"path":"work/a","content":"` + strings.Repeat("a", 64<<10+1) + `"}`, "over 64 KiB"},
		"a mode of four digits":    {`{"path":"work/a","mode":"4755"}`, "octal"},
		"a mode that is not octal": {`{"path":"work/a","mode":"888"}`, "octal"},
		"a file twice":             {`{"path":"work/a"},{"path":"work/a"}`, "cannot both"},
		"a file beneath a file":    {`{"path":"work/a/b"},{"path":"work/a"}`, "cannot both"},
		"an unknown key":           {`{"path":"work/a","owner":"root"}`, "owner"},
		"too many":                 {strings.Repeat(`{"path":"work/a"},`, 32) + `{"path":"work/b"}`, "more than 32"},
	} {
		t.Run(name, func(t *testing.T) {
			text := strings.Replace(good, `"seconds":30`, `"seconds":30,"files":[`+tt.files+`]`, 1)
			_, err := casefile.Read([]byte(text))
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("Read = %v, want a refusal that says %q", err, tt.want)
			}
		})
	}
}

func TestReadRefuses(t *testing.T) {
	for name, edit := range map[string]struct{ old, with, want string }{
		"another format":        {`"format":1`, `"format":2`, "format is 2"},
		"an unknown key":        {`"format":1`, `"format":1,"setup":[]`, "setup"},
		"a key in another case": {`"tool"`, `"Tool"`, "Tool"},
		"a key twice":           {`"format":1`, `"format":1,"format":1`, "duplicate"},
		"text after the case":   {`"seconds":30}`, `"seconds":30}{}`, "after top-level value"},
		"no tool":               {`"tool":"shelf",`, ``, "tool is missing"},
		"a version with a /":    {`1.0.0`, `1/0`, "version"},
		"a control character":   {`["keep"]`, `["ke\u0007ep"]`, "control character"},
		"a long text":           {`["keep"]`, `["` + strings.Repeat("k", 1025) + `"]`, "over 1 KiB"},
		"too many args":         {`["keep"]`, `["keep"` + strings.Repeat(`,"k"`, 63) + `]`, "more than 63"},
		"--apply":               {`["keep"]`, `["keep","--apply"]`, "holds --apply"},
		"--apply with a value":  {`["keep"]`, `["keep","--apply=true"]`, "holds --apply"},
		"--yes":                 {`["keep"]`, `["--yes","keep"]`, "holds --yes"},
		"--confirm":             {`["keep"]`, `["keep","--confirm"]`, "holds --confirm"},
		"--explain":             {`["keep"]`, `["keep","--explain"]`, "holds --explain"},
		"another variable":      {`"TERM":"dumb"`, `"HOME":"/"`, "HOME"},
		"another terminal":      {`"dumb"`, `"vt100"`, "vt100"},
		"a width of 0":          {`"80"`, `"0"`, "COLUMNS"},
		"a width with a zero":   {`"80"`, `"080"`, "COLUMNS"},
		"a cap on entries":      {`"seconds":30`, `"seconds":30,"entries":100`, "entries"},
		"no deadline":           {`,"seconds":30`, ``, "seconds"},
		"a deadline of a day":   {`"seconds":30`, `"seconds":86400`, "seconds"},
	} {
		t.Run(name, func(t *testing.T) {
			text := strings.Replace(good, edit.old, edit.with, 1)
			if text == good {
				t.Fatalf("the case holds no %s", edit.old)
			}
			_, err := casefile.Read([]byte(text))
			if err == nil || !strings.Contains(err.Error(), edit.want) {
				t.Errorf("Read = %v, want a refusal that says %q", err, edit.want)
			}
		})
	}
}

func TestReadTakesATerminalAndRefusesWhatARunCannotState(t *testing.T) {
	at := func(terminal string) string {
		return strings.Replace(good, `"seconds":30`, `"seconds":30,"terminal":`+terminal, 1)
	}
	got, err := casefile.Read([]byte(at(`{"cols":65535,"rows":1,"answers":[{"await":"name? ","send":"a\r"}]}`)))
	want := &casefile.Terminal{Cols: 65535, Rows: 1, Answers: []casefile.Answer{{Await: "name? ", Send: "a\r"}}}
	if err != nil || !reflect.DeepEqual(got.Terminal, want) {
		t.Fatalf("Read = %+v, %v; want %+v", got.Terminal, err, want)
	}
	for name, tt := range map[string]struct{ terminal, want string }{
		"no columns":           {`{"rows":24}`, "1 to 65535"},
		"too many columns":     {`{"cols":65536,"rows":24}`, "1 to 65535"},
		"no rows":              {`{"cols":80}`, "1 to 65535"},
		"too many rows":        {`{"cols":80,"rows":65536}`, "1 to 65535"},
		"an answer to nothing": {`{"cols":80,"rows":24,"answers":[{"send":"a"}]}`, "an await and a send"},
		"nothing typed":        {`{"cols":80,"rows":24,"answers":[{"await":"a"}]}`, "an await and a send"},
		"a long prompt":        {`{"cols":80,"rows":24,"answers":[{"await":"` + strings.Repeat("a", 1025) + `","send":"a"}]}`, "an await and a send"},
		"a long answer":        {`{"cols":80,"rows":24,"answers":[{"await":"a","send":"` + strings.Repeat("a", 1025) + `"}]}`, "an await and a send"},
		"too many answers":     {`{"cols":80,"rows":24,"answers":[` + strings.Repeat(`{"await":"a","send":"a"},`, 16) + `{"await":"a","send":"a"}]}`, "more than 16"},
		"an unknown key":       {`{"cols":80,"rows":24,"streams":[]}`, "streams"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := casefile.Read([]byte(at(tt.terminal)))
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("Read = %v, want a refusal that says %q", err, tt.want)
			}
		})
	}
	if _, err := casefile.Read([]byte(strings.Replace(at(`{"cols":80,"rows":24}`), `"TERM":"dumb",`, ``, 1))); err == nil || !strings.Contains(err.Error(), "holds no TERM") {
		t.Errorf("Read of a terminal without TERM = %v, want a refusal", err)
	}
}
