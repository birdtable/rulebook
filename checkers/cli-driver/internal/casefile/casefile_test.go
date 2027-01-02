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

// Each sequence takes the name its steps add and no other, and the config file's path is one its steps can use.
func TestReadHoldsASequenceToItsNameAndFiles(t *testing.T) {
	const held = `"files":[{"path":"config/a"}]`
	for name, tt := range map[string]struct{ keys, want string }{
		"no sequence on the list":        {`"steps":"dry-run"`, "not one of"},
		"a name with the seven steps":    {`"name":"a"`, "name is taken by no step"},
		"a name no step takes":           {`"steps":"done-twice","name":"a"`, "name is taken by no step"},
		"no name":                        {`"steps":"confirm-by-name"`, "needs a name"},
		"a name that is a flag":          {`"steps":"confirm-by-name","name":"--yes"`, "needs a name"},
		"a path out of the case":         {`"steps":"unread-config","name":"../../a"`, "clean path"},
		"a path that is not clean":       {`"steps":"unread-config","name":"..//config/a"`, "clean path"},
		"a path in no folder":            {`"steps":"unread-config","name":"../other/a"`, "clean path"},
		"a file the case does not write": {`"steps":"unknown-key","name":"../config/a"`, "none of the case's files"},
		"a mode of no file":              {`"steps":"writable-config","name":"../config/b",` + held, "none of the case's files"},
		"a file that is there already":   {`"steps":"unread-config","name":"../config/a",` + held, "has to be free"},
		"a file beneath the name":        {`"steps":"unread-config","name":"../config",` + held, "clean path"},
		"a name a file is beneath":       {`"steps":"unread-config","name":"../config/a/b",` + held, "has to be free"},
		"a name that confirms":           {`"steps":"confirm-by-name","name":"note"`, ""},
		"a config file of the case":      {`"steps":"unknown-key","name":"../config/a",` + held, ""},
		"a config file not there":        {`"steps":"unread-config","name":"../config/b",` + held, ""},
		"a sequence without a name":      {`"steps":"asks-for-yes"`, ""},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := casefile.Read([]byte(strings.Replace(good, `"seconds":30`, `"seconds":30,`+tt.keys, 1)))
			switch {
			case tt.want == "" && err != nil:
				t.Errorf("Read = %v, want the case", err)
			case tt.want != "" && (err == nil || !strings.Contains(err.Error(), tt.want)):
				t.Errorf("Read = %v, want a refusal that says %q", err, tt.want)
			}
		})
	}
}

func TestReadHoldsTheArgsOfASequenceToARunsLimit(t *testing.T) {
	for name, tt := range map[string]struct {
		keys string
		args int
		want string
	}{
		"confirm-by-name at the limit":   {`"steps":"confirm-by-name","name":"note"`, 61, ""},
		"confirm-by-name past the limit": {`"steps":"confirm-by-name","name":"note"`, 62, "more than 64"},
		"explain-only at the limit":      {`"steps":"explain-only"`, 62, ""},
		"explain-only past the limit":    {`"steps":"explain-only"`, 63, "more than 64"},
		"asks-for-yes past the limit":    {`"steps":"asks-for-yes"`, 63, "more than 64"},
		"done-twice with every arg":      {`"steps":"done-twice"`, 63, ""},
	} {
		t.Run(name, func(t *testing.T) {
			data := strings.Replace(good, `"seconds":30`, `"seconds":30,`+tt.keys, 1)
			data = strings.Replace(data, `["keep"]`, `["keep"`+strings.Repeat(`,"k"`, tt.args-1)+`]`, 1)
			_, err := casefile.Read([]byte(data))
			switch {
			case tt.want == "" && err != nil:
				t.Errorf("Read = %v, want the case", err)
			case tt.want != "" && (err == nil || !strings.Contains(err.Error(), tt.want)):
				t.Errorf("Read = %v, want a refusal that says %q", err, tt.want)
			}
		})
	}
}
