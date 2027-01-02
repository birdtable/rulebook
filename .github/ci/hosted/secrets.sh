# supply.secrets.1, .6 and .7: the secret scan in the hooks and in hosted jobs, read by Conftest and ast-grep.
# Run with bash from the root of the repository. "add" writes two new rules as proposed, seven policies, two ast-grep
# checks and their pairs. The check of the rulebook's own runner on supply.secrets.1 stays. "promote" writes the
# decisions and puts the two new rules on trial, and runs only after the hosted run has proved every pair. It stops at
# the first thing that isn't as expected.
set -euo pipefail

# The policies. A part begins the entries that name it, below their package line.
IFS= read -r -d '' POLICIES <<'TEXT' || true
=== part head
# The files the scope names arrive as one document of their text.
files[path] := text if {
	some d in input
	regex.match(`^([A-Za-z]:)?/.*/gragas-text\.json$`, d.path)
	path := d.contents.path
	not nested(path)
	text := d.contents.contents
}

# A lefthook file git never reads, since it lies below the root. A workflow may have that name too, and is read.
nested(path) if {
	regex.match(`^\./.+/\.?lefthook[^/]*\.ya?ml$`, path)
	not regex.match(`^\./\.(?:config|github/workflows)/`, path)
}

name(path) := regex.replace(path, `^.*/`, "")

is_yaml(path) if regex.match(`\.ya?ml$`, path)

is_program(path) if regex.match(`\.([cm]?[jt]s|py)$`, path)

is_make(path) if name(path) in {"GNUmakefile", "Makefile"}

# A script by its ending, or a file without one, as a hook is. Notes beside the scripts aren't run.
is_shell(path) if {
	regex.match(`^[^.]+$|\.(?:ba|da|z)?sh$`, name(path))
	not is_make(path)
}

# The texts a parsed YAML file runs: below run, cmd, cmds or sh, and a task written as its command alone.
runs(doc) := {text |
	walk(doc, [where, text])
	is_string(text)
	keys := [key | some key in where; is_string(key)]
	runs_at(keys)
}

runs_at(keys) if keys[count(keys) - 1] in {"cmd", "cmds", "run", "sh"}

runs_at(keys) if {
	count(keys) == 2
	keys[0] == "tasks"
}

# What each file, script, task and target runs. The part after # is the tool and the name that start it.
node[path] contains text if {
	some path, text in files
	is_shell(path)
}

node[path] contains text if {
	some path, whole in files
	is_yaml(path)
	not startswith(name(path), "Taskfile.")
	some text in runs(yaml.unmarshal(whole))
}

node[key] contains text if {
	some path, whole in files
	name(path) == "package.json"
	some script, text in json.unmarshal(whole).scripts
	key := sprintf("%s#npm:%s", [path, script])
}

node[key] contains text if {
	some path, whole in files
	startswith(name(path), "Taskfile.")
	some task, body in yaml.unmarshal(whole).tasks
	some text in runs({"tasks": {task: body}})
	key := sprintf("%s#task:%s", [path, task])
}

node[key] contains text if {
	some path, whole in files
	startswith(name(path), "Taskfile.")
	some task, body in yaml.unmarshal(whole).tasks
	walk(body, [where, other])
	is_string(other)
	keys := [k | some k in where; is_string(k)]
	keys[count(keys) - 1] in {"deps", "task"}
	text := sprintf("task %s", [other])
	key := sprintf("%s#task:%s", [path, task])
}

node[key] contains text if {
	some path, whole in files
	is_make(path)
	some m in regex.find_all_string_submatch_n(`(?m)^([\w./-]+)[ \t]*:([^=\n][^\n]*)?\n((?:\t[^\n]*\n|[ \t]*\n)*)`, concat("", [whole, "\n"]), -1)
	text := sprintf("make %s\n%s", [m[2], m[3]])
	key := sprintf("%s#make:%s", [path, m[1]])
}

# The commands of a shell text: lines joined at a backslash, without comments, cut where the shell cuts them. A
# command whose failure is thrown away gets a word of ours.
commands(text) := {trim_space(part) |
	joined := regex.replace(text, `\\\r?\n\s*`, " ")
	said := regex.replace(joined, `(?m)(^|\s)#.*$`, "${1}")
	kept := regex.replace(said, `\|\|\s*(?:true\b|exit\s+0\b|:(\s|;|$))`, " --failure-thrown-away ${1}")
	plain := regex.replace(kept, `[0-9]*>&[0-9-]+`, " ")
	filled := regex.replace(plain, `(--?[A-Za-z][A-Za-z-]*(?:=|\s+)["']?)\$\([^()]*\)`, "${1}substituted")
	some part in regex.split(`[;&|()\n\x60]+`, filled)
}

words(text) := [word |
	some word in regex.split(`\s+`, regex.replace(text, `["']`, ""))
	word != ""
]

starts_gitleaks := concat("", [
	`^(?:["'@!{\s]|(?:if|then|elif|else|do|while|until|exec|command|time|env|npx|(?:ba|da|z)?sh\s+-[a-z]*c)\s`,
	`|[A-Za-z_][A-Za-z0-9_]*=\S*\s|go\s+(?:run|tool)\s|pnpm\s+exec\s|mise\s+exec\s+(?:\S+\s+)*?--\s|docker\s+run\s+(?:\S+\s+)*?)*`,
	`(?:[^\s"']*/)?gitleaks(?:/v[0-9]+)?(?:[@:]\S+)?["']?\s+(.*)$`,
])

verbs := {"detect", "dir", "directory", "file", "git", "protect", "stdin"}

# The words a command hands to gitleaks, from a text. One that names none of its scans, such as version, isn't there.
calls(text) := {given |
	some command in commands(text)
	some m in regex.find_all_string_submatch_n(starts_gitleaks, command, 1)
	given := words(m[1])
	some word in given
	word in verbs
}

verb(call) := found[0] if found := [word | some word in call; word in verbs]

# Flags that stand in a variable aren't read, so what a call lacks is not known there.
hidden(call) if {
	some word in call
	regex.match(`\$[@*]|\[[@*]\]|\$\{?\w*(?i:args|flags|options|opts)\w*`, word)
}

# The file a node stands in.
home(key) := regex.replace(key, `#(?:make|npm|task):.*$`, "")
=== part reach

# What a text starts: a file by its name, and a script, a task or a target by the tool that runs it.
by_name[word] contains path if {
	some path, _ in files
	not is_yaml(path)
	not is_make(path)
	not endswith(path, ".json")
	some word in {name(path), concat("", ["/", name(path)])}
	regex.match(`^/|\.`, word)
}

by_runner[start] contains key if {
	some key, _ in node
	start := regex.replace(key, `^[^#]*#`, "")
	start != key
}

runner := {"bun": "npm", "npm": "npm", "pnpm": "npm", "task": "task", "yarn": "npm"}

targets(text) := found if {
	quiet := regex.replace(regex.replace(text, `(?m)(^|\s)#.*$`, "${1}"), `\b(?:echo|printf)\b[^\n;&|]*`, "")
	by_file := {path | some word in regex.find_n(`/?[\w.-]+`, quiet, -1); some path in by_name[word]}
	by_tool := {key |
		some m in regex.find_all_string_submatch_n(`(?:^|[\s;&|("'@])(npm|pnpm|yarn|bun|make|task|\$[({]MAKE[)}])((?:[ \t]+[^\s;&|()"']+)+)`, quiet, -1)
		some word in words(split(m[2], " -- ")[0])
		some key in by_runner[sprintf("%s:%s", [object.get(runner, m[1], "make"), word])]
	}
	found := by_file | by_tool
}

edges[key] := found if {
	some key, texts in node
	found := targets(concat("\n", texts))
}

edges[path] := targets(text) if {
	some path, text in files
	is_program(path)
}
=== part stage

# The hook of the stage: a file of its name, and its block in lefthook's file with the scripts that block names.
is_lefthook(path) if regex.match(`(^|/)\.?lefthook\.ya?ml$`, path)

block[path] := body if {
	some path, whole in files
	is_lefthook(path)
	body := yaml.unmarshal(whole)[stage]
}

# git starts a hook from the folder it is told of, and from none below it.
is_hook(path) if {
	regex.match(`^\./(?:hooks|\.githooks|\.husky|\.lefthook)/[^/]+$`, path)
	name(path) == stage
}

hooks contains path if {
	some path, _ in files
	is_hook(path)
}

hooks contains path if some path, _ in block

started contains files[path] if {
	some path in hooks
	is_hook(path)
}

started contains text if {
	some body in block
	some text in runs(body)
}

started contains text if {
	some body in block
	walk(body, [where, value])
	some script in script_names(where, value)
	some path, text in files
	endswith(path, sprintf("/%s/%s", [stage, script]))
}

script_names(where, value) := {value} if {
	is_string(value)
	where[count(where) - 1] == "script"
}

script_names(where, value) := object.keys(value) if {
	is_object(value)
	where[count(where) - 1] == "scripts"
}

reached := graph.reachable(edges, targets(concat("\n", started)))

read contains text if some text in started

read contains text if {
	some key in reached
	some text in node[key]
}

scans contains call if {
	some text in read
	some call in calls(text)
}

scanned if {
	some call in scans
	fits(call)
	not "--failure-thrown-away" in call
}

# Something is started that is named for the scan and can't be read here.
unread if {
	some path, whole in files
	is_lefthook(path)
	some key in {"extends", "remotes"}
	yaml.unmarshal(whole)[key]
}

unread if {
	some path in reached
	is_program(path)
	contains(files[path], "gitleaks")
}

unread if {
	some text in read
	some command in commands(text)
	regex.match(`(?i)secret|gitleaks`, command)
	not regex.match(`^(?:if\s+)?(?:!\s+)?(?:echo|printf|command\s+-v|which|type|hash|test|\[)(?:\s|$)|gitleaks["']?\s+version`, command)
	count(calls(command)) == 0
	count(targets(command)) == 0
}

unread if {
	some call in scans
	hidden(call)
}

# A scan of this kind that can be read and doesn't fit is red, whatever else is started.
silent if {
	unread
	not near
}

near if {
	some call in scans
	like(call)
	not hidden(call)
}

hook_file := min(hooks) if count(hooks) != 0

hook_file := min(object.keys(files)) if count(hooks) == 0
=== entry supply_secrets_1_commit head reach stage
stage := "pre-commit"

like(call) if verb(call) in {"git", "protect"}

fits(call) if {
	like(call)
	"--staged" in call
}

deny contains {"msg": "supply.secrets.1: no commit hook is seen to run gitleaks over the staged changes", "file": hook_file} if {
	not scanned
	not silent
}
=== entry supply_secrets_1_push head reach stage
stage := "pre-push"

like(call) if {
	verb(call) in {"detect", "git"}
	count({word | some word in call; word in {"--no-git", "--pre-commit", "--staged"}}) == 0
}

fits(call) if {
	like(call)
	not hidden(call)
	whole(call)
}

# gitleaks reads every branch where it is given no options for git log. Options of the project's own have to name them
# all, and nothing that leaves a commit out.
whole(call) if not chosen(call)

whole(call) if {
	given := {trim_prefix(word, "--log-opts=") | some word in call}
	"--all" in given
	narrowing := {word |
		some word in given
		regex.match(`^(?:-\d+|-n\d*|--(?:since|until|after|before|max-count|not|first-parent|no-merges|merges|skip|author|committer|grep)(?:=.*)?|--|\^.*|.*[^./]\.\.\.?[^./].*)$`, word)
	}
	count(narrowing) == 0
}

chosen(call) if {
	some word in call
	startswith(word, "--log-opts")
}

deny contains {"msg": "supply.secrets.1: no pre-push hook is seen to run gitleaks over the whole history", "file": hook_file} if {
	not scanned
	not silent
}
=== entry supply_secrets_1_redact head
redacted(call) if {
	some word in call
	word in {"--redact", "--redact=100"}
}

deny contains {"msg": sprintf("supply.secrets.1: %v runs gitleaks without --redact, so a finding prints the secret", [key]), "file": home(key)} if {
	some key, texts in node
	some text in texts
	some call in calls(text)
	not hidden(call)
	not redacted(call)
}
=== entry supply_secrets_1_exit head
passes(call) if "--exit-code=0" in call

passes(call) if {
	some i, word in call
	word == "--exit-code"
	call[i + 1] == "0"
}

deny contains {"msg": sprintf("supply.secrets.1: %v runs gitleaks with exit code 0, so a secret it finds stops nothing", [key]), "file": home(key)} if {
	some key, texts in node
	some text in texts
	some call in calls(text)
	passes(call)
}
=== entry supply_secrets_6_allow head
strict(call) if {
	some word in call
	word in {"--ignore-gitleaks-allow", "--ignore-gitleaks-allow=true"}
}

deny contains {"msg": sprintf("supply.secrets.6: %v runs gitleaks without --ignore-gitleaks-allow, so a comment in the code switches a finding off", [key]), "file": home(key)} if {
	some key, texts in node
	some text in texts
	some call in calls(text)
	not hidden(call)
	not strict(call)
}
=== entry supply_secrets_6_ignore_file
# An ignore file that names a finding. gitleaks passes over an empty line and a comment.
deny contains {"msg": sprintf("supply.secrets.6: %v switches secret findings off", [path]), "file": path} if {
	some d in input
	regex.match(`^([A-Za-z]:)?/.*/gragas-text\.json$`, d.path)
	path := d.contents.path
	regex.match(`(^|/)\.gitleaksignore$`, path)
	some line in split(d.contents.contents, "\n")
	regex.match(`^\s*[^#\s]`, line)
}
=== entry supply_secrets_7_depth head reach
reads_history(text) if {
	some call in calls(text)
	verb(call) in {"detect", "git"}
	count({word | some word in call; word in {"--no-git", "--pre-commit", "--staged"}}) == 0
}

# What a job runs: its own steps, and what they start by name.
job_texts(job) := own | started if {
	own := runs(job)
	started := {text |
		some key in graph.reachable(edges, targets(concat("\n", own)))
		some text in node[key]
	}
}

scans_history(job) if {
	some text in job_texts(job)
	reads_history(text)
}

scans_history(job) if {
	some step in job.steps
	startswith(step.uses, "gitleaks/gitleaks-action@")
}

checks_out(job) if {
	some step in job.steps
	startswith(step.uses, "actions/checkout@")
}

whole_checkout(job) if {
	some step in job.steps
	startswith(step.uses, "actions/checkout@")
	step["with"]["fetch-depth"] in {0, "0"}
}

whole_checkout(job) if {
	some text in job_texts(job)
	regex.match(`\bgit\s+fetch\s[^\n;&|]*--unshallow\b`, text)
}

deny contains {"msg": sprintf("supply.secrets.7: job %v of %v scans the history for secrets and checks out a part of it", [id, path]), "file": path} if {
	some path, whole in files
	regex.match(`(^|/)\.github/workflows/[^/]+\.ya?ml$`, path)
	some id, job in yaml.unmarshal(whole).jobs
	scans_history(job)
	checks_out(job)
	not whole_checkout(job)
}
TEXT
export POLICIES

IFS= read -r -d '' DATA <<'TEXT' || true
{
 "mark": {
  "tag": "strict-secret-scan",
  "description": "A project that lets nothing in the repository hide a secret from the scan and scans the whole history in its hosted jobs, so the two rules that hold it to that bind it."
 },
 "globs": [
  "**/lefthook*.yml",
  "**/lefthook*.yaml",
  "**/.lefthook*.yml",
  "**/.lefthook*.yaml",
  "**/Lefthook*.yml",
  "**/Lefthook*.yaml",
  ".lefthook/**/*",
  "hooks/**/*",
  ".githooks/**/*",
  ".husky/**/*",
  "*.sh",
  "scripts/*",
  "scripts/**/*.sh",
  "scripts/**/*.mjs",
  "scripts/**/*.js",
  "scripts/**/*.cjs",
  "scripts/**/*.ts",
  "scripts/**/*.py",
  "Taskfile.yml",
  "Taskfile.yaml",
  "Makefile",
  "GNUmakefile",
  "package.json",
  ".github/workflows/*.yml",
  ".github/workflows/*.yaml",
  ".gitleaksignore",
  "**/.gragas/pin.json",
  "**/.gragas/presets/conftest/caps.json"
 ],
 "entries": [
  {
   "entry": "supply_secrets_1_commit",
   "rule": "supply.secrets.1",
   "pair": 2,
   "pair_path": "lefthook.yml"
  },
  {
   "entry": "supply_secrets_1_push",
   "rule": "supply.secrets.1",
   "pair": 3,
   "pair_path": "lefthook.yml"
  },
  {
   "entry": "supply_secrets_1_redact",
   "rule": "supply.secrets.1",
   "pair": 4,
   "pair_path": "scripts/secrets.sh"
  },
  {
   "entry": "supply_secrets_1_exit",
   "rule": "supply.secrets.1",
   "pair": 5,
   "pair_path": "scripts/secrets.sh"
  },
  {
   "entry": "supply_secrets_6_allow",
   "rule": "supply.secrets.6",
   "pair": 1,
   "pair_path": "scripts/secrets.sh"
  },
  {
   "entry": "supply_secrets_6_ignore_file",
   "rule": "supply.secrets.6",
   "pair": 2,
   "pair_path": ".gitleaksignore"
  },
  {
   "entry": "supply_secrets_7_depth",
   "rule": "supply.secrets.7",
   "pair": 1,
   "pair_path": ".github/workflows/secrets.yml"
  }
 ],
 "ast": [
  {
   "rule": "supply.secrets.1",
   "entry": "supply-secrets-1-redact-js",
   "pair": 6,
   "value": {
    "kind": "array",
    "all": [
     {
      "not": {
       "has": {
        "kind": "string",
        "regex": "^[\"']--redact(=100)?[\"']$"
       }
      }
     },
     {
      "any": [
       {
        "all": [
         {
          "has": {
           "kind": "string",
           "regex": "^[\"']--no-banner(=true)?[\"']$"
          }
         },
         {
          "inside": {
           "kind": "program",
           "stopBy": "end",
           "has": {
            "kind": "string",
            "regex": "^[\"']gitleaks[\"']$",
            "stopBy": "end"
           }
          }
         }
        ]
       },
       {
        "all": [
         {
          "not": {
           "has": {
            "kind": "spread_element"
           }
          }
         },
         {
          "has": {
           "kind": "string",
           "regex": "^[\"'](detect|dir|directory|file|git|protect|stdin)[\"']$"
          }
         },
         {
          "inside": {
           "kind": "arguments",
           "has": {
            "kind": "string",
            "regex": "^[\"']gitleaks[\"']$"
           }
          }
         }
        ]
       }
      ]
     }
    ]
   },
   "message": "supply.secrets.1: run gitleaks with --redact, so a finding does not print the secret (rulebook base/supply, secrets)",
   "pair_path": "scripts/secrets.mjs"
  },
  {
   "rule": "supply.secrets.6",
   "entry": "supply-secrets-6-allow-js",
   "pair": 3,
   "value": {
    "kind": "array",
    "all": [
     {
      "not": {
       "has": {
        "kind": "string",
        "regex": "^[\"']--ignore-gitleaks-allow(=true)?[\"']$"
       }
      }
     },
     {
      "any": [
       {
        "all": [
         {
          "has": {
           "kind": "string",
           "regex": "^[\"']--no-banner(=true)?[\"']$"
          }
         },
         {
          "inside": {
           "kind": "program",
           "stopBy": "end",
           "has": {
            "kind": "string",
            "regex": "^[\"']gitleaks[\"']$",
            "stopBy": "end"
           }
          }
         }
        ]
       },
       {
        "all": [
         {
          "not": {
           "has": {
            "kind": "spread_element"
           }
          }
         },
         {
          "has": {
           "kind": "string",
           "regex": "^[\"'](detect|dir|directory|file|git|protect|stdin)[\"']$"
          }
         },
         {
          "inside": {
           "kind": "arguments",
           "has": {
            "kind": "string",
            "regex": "^[\"']gitleaks[\"']$"
           }
          }
         }
        ]
       }
      ]
     }
    ]
   },
   "message": "supply.secrets.6: run gitleaks with --ignore-gitleaks-allow, so a comment does not switch a finding off (rulebook base/supply, secrets)",
   "pair_path": "scripts/secrets.mjs"
  }
 ],
 "misses": {
  "supply_secrets_1_commit": "A script is followed by its file name and a task by its name, from the hook files, scripts/, *.sh at the root, package.json, Taskfile and Makefile; a script elsewhere, a package below the root and a justfile are not. A call with its flags in a shell array or an options variable is not judged. Silent where the hook extends a shared file or starts a program or a command named for secrets that it cannot read: nothing is known to be covered there. Hooks are read from lefthook.yml at the root or in .config and from hooks, .githooks, .husky and .lefthook; a project with another kind, or none, is red. A disabled job, set +e and a pipe that hides the result are not seen. The scanner's pin, its config, the land tier and untracked files are not checked. A call fed to gitleaks stdin is red.",
  "supply_secrets_1_push": "A script is followed by its file name and a task by its name, from the hook files, scripts/, *.sh at the root, package.json, Taskfile and Makefile; a script elsewhere, a package below the root and a justfile are not. A call with its flags in a shell array or an options variable is not judged. Silent where the hook extends a shared file or starts a program or a command named for secrets that it cannot read: nothing is known to be covered there. Hooks are read from lefthook.yml at the root or in .config and from hooks, .githooks, .husky and .lefthook; a project with another kind, or none, is red. A disabled job, set +e and a pipe that hides the result are not seen. The scanner's pin, its config, the land tier and untracked files are not checked. Options for git log pass only with --all and nothing that narrows them, so a range or a value filled in at run time is red. A full scan that another job runs does not count.",
  "supply_secrets_1_redact": "Every gitleaks call in a readable hook file, script, task or workflow step. A call with its flags in a shell array or an options variable is not judged. A call from a program is for the ast-grep entry, and one from Python or TypeScript is not seen. --redact below 100 is red.",
  "supply_secrets_1_exit": "Every gitleaks call in a readable hook file, script, task or workflow step that asks for exit code 0. A call with its flags in a shell array or an options variable is not judged. A result thrown away by || true is for the commit and push entries; one dropped by a program is not seen.",
  "supply-secrets-1-redact-js": "JavaScript in scripts/ and the hook folders alone: an array of arguments that holds --no-banner in a file that names gitleaks, or the array handed to a call beside gitleaks. TypeScript, Python, a flag pushed later (red) and an array without --no-banner that is built up from parts are not seen.",
  "supply_secrets_6_allow": "Every gitleaks call in a readable hook file, script, task or workflow step. A call with its flags in a shell array or an options variable is not judged. A call from a program is for the ast-grep entry, and one from Python or TypeScript is not seen. An allowlist in the scanner's config is not read, and neither is a file named by --baseline-path, whose findings gitleaks leaves out.",
  "supply_secrets_6_ignore_file": "A .gitleaksignore at the root. One below the root, or another file named by --gitleaks-ignore-path, is not read, and neither is an allowlist in the scanner's config.",
  "supply-secrets-6-allow-js": "JavaScript in scripts/ and the hook folders alone: an array of arguments that holds --no-banner in a file that names gitleaks, or the array handed to a call beside gitleaks. TypeScript, Python, a flag pushed later (red) and an array without --no-banner that is built up from parts are not seen.",
  "supply_secrets_7_depth": "A script is followed by its file name and a task by its name, from the hook files, scripts/, *.sh at the root, package.json, Taskfile and Makefile; a script elsewhere, a package below the root and a justfile are not. A call with its flags in a shell array or an options variable is not judged. Only gitleaks and its action are known as scanners. A scan started by a program, a composite action or a called workflow is not followed. One whole checkout in the job is enough, whichever folder it fills, and a depth given by an expression is red."
 },
 "fresh": {
  "supply.secrets.6": {
   "statement": "Run every secret scan with the allow comments switched off, and keep no ignore file that names a finding, so nothing in the repository hides a secret.",
   "reasoning": {
    "definition": "Three things in a repository take a finding away without a trace in the scan: a gitleaks:allow comment on the line, a fingerprint in .gitleaksignore, and a report of old findings that --baseline-path names. The first is closed by --ignore-gitleaks-allow on every run, at commit, at push and in a hosted job. The second is closed by an ignore file that is absent or names nothing. The third is for the review: no check here reads that flag. The rule binds a project that declares the mark strict-secret-scan. A finding that is no secret is written another way, or the project waives this rule with a reason and an end.",
    "pros": [
     "Whoever commits a secret can add the comment or the fingerprint in the same commit, and the scan is green.",
     "With the whole history scanned at every push, one line in an ignore file hides a secret for good."
    ],
    "cons": [
     "A project with an ignore file needs a waiver, or has to remove the findings it lists.",
     "Where the mark is declared, the policies end the run red while the rule is on trial too, since the tool has no softer level for a policy that refuses.",
     "An allowlist in the scanner's own config still takes findings away: that file is reviewed as the scanner's config, and this rule does not read it."
    ]
   },
   "sources": [
    {
     "ref": "gitleaks-readme",
     "where": "gitleaks:allow and .gitleaksignore: a comment on the line or a fingerprint in the file ignores the finding; --ignore-gitleaks-allow ignores the comments",
     "backs": "statement"
    }
   ]
  },
  "supply.secrets.7": {
   "statement": "Check out the whole history in every hosted job that scans git history for secrets, not the one commit a checkout fetches by default.",
   "reasoning": {
    "definition": "The checkout of such a job sets fetch-depth: 0, or a step fetches the rest before the scan. A job that scans only the files as they are needs no history and is not meant. The rule binds a project that declares the mark strict-secret-scan.",
    "pros": [
     "A checkout fetches a single commit by default, so the scan reads that commit, finds nothing and is green while the secret stands in the history."
    ],
    "cons": [
     "A whole checkout of a large repository takes longer.",
     "Where the mark is declared, the policy ends the run red while the rule is on trial too, since the tool has no softer level for a policy that refuses."
    ]
   },
   "sources": [
    {
     "ref": "actions-checkout-readme",
     "where": "Only a single commit is fetched by default; fetch-depth: 0 fetches all history for all branches and tags",
     "backs": "statement"
    }
   ]
  }
 }
}
TEXT
export DATA

# rows check | rows source | rows rest: every mode works its change out first, and stops before it writes anything when
# one thing isn't as expected. "source" writes the one source a command below asks for.
rows() {
node - "$1" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const mode = process.argv[2];
const files = new Map();
const read = (path) => files.get(path) ?? fs.readFileSync(path, 'utf8');
const rowsOf = (file) => read('rulebook/' + file).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const append = (file, rows, key) => {
  const held = rowsOf(file);
  for (const row of rows) assert.ok(!held.some((h) => h[key] === row[key]), file + ' holds ' + row[key]);
  files.set('rulebook/' + file, read('rulebook/' + file) + rows.map((r) => JSON.stringify(r) + '\n').join(''));
};
const data = JSON.parse(process.env.DATA);

// The tools this needs are locked, and the source is as expected.
const lock = JSON.parse(read('plugins/lock.json'));
assert.ok(lock.plugins.some((p) => p.name === 'conftest' && p.version === '5.0.0'), 'plugins/lock.json holds no conftest 5.0.0');
assert.ok(read('tools.yaml').includes('\n  conftest@5.0.0: '), 'tools.yaml has no line for conftest 5.0.0');
for (const tool of ['ast-grep', 'conftest']) assert.ok(rowsOf('tools.jsonl').some((r) => r.tool_id === tool), 'tools.jsonl has no ' + tool);
assert.ok(rowsOf('sources.jsonl').some((r) => r.source_id === 'gitleaks-readme'));

// The policies, each with the parts it names.
const parts = {};
const regos = {};
for (const block of process.env.POLICIES.split(/^=== /m).slice(1)) {
  const [, kind, name, uses, body] = block.match(/^(part|entry) (\w+)((?: \w+)*)\n([\s\S]*)$/);
  if (kind === 'part') parts[name] = body;
  else regos[name] = ['package gragas.' + name + '\n', ...uses.split(' ').filter(Boolean).map((p) => { assert.ok(parts[p], p); return parts[p]; }), body].join('\n');
}
assert.deepEqual(Object.keys(regos).sort(), data.entries.map((e) => e.entry).sort());
assert.deepEqual(Object.keys(data.misses).sort(), [...data.entries, ...data.ast].map((e) => e.entry).sort());

const book = 'rulebook/base/supply/rules/secrets.jsonl';
const lines = read(book).split('\n').filter(Boolean);
const rules = lines.map((l) => JSON.parse(l));
const ruleOf = (id) => rules.find((r) => r.id === id);
const old = ruleOf('supply.secrets.1');
assert.ok(old, 'supply.secrets.1 is not in ' + book);
assert.equal(old.status, 'active');
assert.ok(!('scopes' in old), 'supply.secrets.1 has a scope');
assert.deepEqual(old.pairs.map((p) => p.number), [1]);
assert.deepEqual(old.bindings.map((b) => b.entry), ['gate-steps/secrets-scanned']);
const fresh = Object.keys(data.fresh);
if (mode === 'rest') {
  for (const id of fresh) {
    assert.equal(ruleOf(id)?.status, 'proposed', id + ' is not proposed');
    assert.equal(ruleOf(id).statement, data.fresh[id].statement);
    assert.ok(!ruleOf(id).bindings?.length, id + ' has a binding');
  }
} else assert.deepEqual(fresh.filter(ruleOf), []);

if (mode !== 'rest') {
  append('sources.jsonl', [
    { kind: 'vendor-document', locator: 'url:https://github.com/actions/checkout', source_id: 'actions-checkout-readme', title: 'actions/checkout: the README', verified: '2027-01-02' },
  ], 'source_id');
} else {
  // The scope takes the next free id. It has path tags alone, so the rules stay in force in every project, and its files
  // are what the policies read. pin.json and caps.json are there in every project, so one with
  // none of the others has a file too. The scope holds for our runner's entry as well, which drops a finding outside it:
  // so it names every hook file that entry can report on, more than git runs, and the policies leave the rest out.
  // The two new rules have a scope of their own with the same files, and the mark: they bind a project that declares it.
  const last = Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2))));
  const scope = 's-' + (last + 1);
  const marked = 's-' + (last + 2);
  const place = Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === 'mark').map((t) => t.position));
  const both = [[scope, []], [marked, [data.mark.tag]]];
  append('tags.jsonl', [
    { description: data.mark.description, dimension_id: 'mark', name: data.mark.tag, position: place + 1, tag_id: data.mark.tag },
    ...both.map(([id]) => ({ description: data.globs.join(' '), dimension_id: 'path', tag_id: 'path.' + id })),
  ], 'tag_id');
  append('tag_matchers.jsonl', both.flatMap(([id]) => data.globs.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + id }))), 'tag_id');
  const words = (list) => list.map((g) => JSON.stringify(g)).join(' ');
  append('scopes.jsonl', both.map(([id, marks]) => ({ description: '[] [' + words(data.globs) + '] [' + words(marks) + ']', scope_id: id })), 'scope_id');
  append('scope_tags.jsonl', both.flatMap(([id, marks]) => [...marks, 'path.' + id].map((tag_id) => ({ is_excluded: false, scope_id: id, tag_id }))), 'scope_id');

  const common = (e) => ({ severity: 'error', rung: 2, run_point: 'commit', pair: e.pair, pair_path: e.pair_path, misses: data.misses[e.entry] });
  const bindings = [
    ...data.entries.map((e) => [e.rule, { tool: 'conftest', target: 'config', entry: e.entry, options: { rego: regos[e.entry], read: 'lines' }, ...common(e) }]),
    ...data.ast.map((e) => [e.rule, { tool: 'ast-grep', target: 'source', entry: e.entry, value: e.value, options: { language: 'javascript', message: e.message }, ...common(e) }]),
  ];
  const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
  for (const id of ['supply.secrets.1', ...fresh]) {
    const rule = ruleOf(id);
    const mine = bindings.filter(([of]) => of === id).map(([, b]) => b).sort((a, b) => a.pair - b.pair);
    if (data.fresh[id]) {
      rule.files = ['repository'];
      rule.tags = ['base', 'supply', 'supply.secrets', 'subject.security'];
      rule.reasoning = data.fresh[id].reasoning;
      rule.sources = data.fresh[id].sources;
      rule.relations = { relates: ['supply.secrets.1'] };
    }
    rule.scopes = [data.fresh[id] ? marked : scope];
    rule.pairs = [...(rule.pairs ?? []), ...mine.map((b) => ({ number: b.pair, target: b.target }))];
    rule.bindings = [...(rule.bindings ?? []), ...mine];
    assert.deepEqual(rule.pairs.map((p) => p.number), rule.pairs.map((_, i) => i + 1));
    assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
    lines[rules.indexOf(rule)] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
  }
  files.set(book, lines.map((l) => l + '\n').join(''));
}
if (mode !== 'check') for (const [path, text] of files) fs.writeFileSync(path, text);
JS
}

add() {
# Everything is checked before anything is written.
grep -qx 'supply\.secrets\.1' rulebook/ids.lock || { echo 'supply.secrets.1 is not there.' >&2; exit 1; }
for id in supply.secrets.6 supply.secrets.7; do
  if grep -qxF "$id" rulebook/ids.lock; then echo "$id is taken." >&2; exit 1; fi
done
if grep -qF '"tag_id":"strict-secret-scan"' rulebook/tags.jsonl; then echo 'The mark strict-secret-scan is taken.' >&2; exit 1; fi
for dir in supply.secrets.1/{2,3,4,5,6} supply.secrets.6 supply.secrets.7; do
  [ ! -e "rulebook/pairs/$dir" ] || { echo "pair $dir is there already." >&2; exit 1; }
done
rows check

# 1. The source, the two new rules by their command, then the rest of the rows
rows source
gragas rule new --concern supply.secrets --strength must --source gitleaks-readme --statement "Run every secret scan with the allow comments switched off, and keep no ignore file that names a finding, so nothing in the repository hides a secret." --apply
gragas rule new --concern supply.secrets --strength must --source actions-checkout-readme --statement "Check out the whole history in every hosted job that scans git history for secrets, not the one commit a checkout fetches by default." --apply
grep -qxF supply.secrets.6 rulebook/ids.lock
grep -qxF supply.secrets.7 rulebook/ids.lock
rows rest

# 2. The pairs. Each is a small project: its hook file, and the script the hook starts.
mkdir -p rulebook/pairs/supply.secrets.1/2/bad \
  rulebook/pairs/supply.secrets.1/2/bad/packages/web \
  rulebook/pairs/supply.secrets.1/2/bad/scripts \
  rulebook/pairs/supply.secrets.1/2/good \
  rulebook/pairs/supply.secrets.1/2/good/scripts \
  rulebook/pairs/supply.secrets.1/3/bad \
  rulebook/pairs/supply.secrets.1/3/bad/hooks/old \
  rulebook/pairs/supply.secrets.1/3/bad/scripts \
  rulebook/pairs/supply.secrets.1/3/good \
  rulebook/pairs/supply.secrets.1/3/good/scripts \
  rulebook/pairs/supply.secrets.1/4/bad \
  rulebook/pairs/supply.secrets.1/4/bad/scripts \
  rulebook/pairs/supply.secrets.1/4/good \
  rulebook/pairs/supply.secrets.1/4/good/scripts \
  rulebook/pairs/supply.secrets.1/5/bad \
  rulebook/pairs/supply.secrets.1/5/bad/scripts \
  rulebook/pairs/supply.secrets.1/5/good \
  rulebook/pairs/supply.secrets.1/5/good/scripts \
  rulebook/pairs/supply.secrets.1/6/bad/scripts \
  rulebook/pairs/supply.secrets.1/6/good/scripts \
  rulebook/pairs/supply.secrets.6/1/bad \
  rulebook/pairs/supply.secrets.6/1/bad/scripts \
  rulebook/pairs/supply.secrets.6/1/good \
  rulebook/pairs/supply.secrets.6/1/good/scripts \
  rulebook/pairs/supply.secrets.6/2/bad \
  rulebook/pairs/supply.secrets.6/2/good \
  rulebook/pairs/supply.secrets.6/3/bad/scripts \
  rulebook/pairs/supply.secrets.6/3/good/scripts \
  rulebook/pairs/supply.secrets.7/1/bad/.github/workflows \
  rulebook/pairs/supply.secrets.7/1/bad/scripts \
  rulebook/pairs/supply.secrets.7/1/good/.github/workflows \
  rulebook/pairs/supply.secrets.7/1/good/scripts
cat > rulebook/pairs/supply.secrets.1/2/good/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/2/good/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.1/2/bad/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/2/bad/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.1/2/bad/packages/web/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/3/good/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/3/good/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.1/3/bad/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/3/bad/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow --log-opts="origin/main..HEAD"
PAIR
cat > rulebook/pairs/supply.secrets.1/3/bad/hooks/old/pre-push <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.1/4/good/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/4/good/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.1/4/bad/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/4/bad/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.1/5/good/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/5/good/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.1/5/bad/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.1/5/bad/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow --exit-code 0
PAIR
cat > rulebook/pairs/supply.secrets.1/6/good/scripts/secrets.mjs <<'PAIR'
import { spawnSync } from 'node:child_process';

const scan = ['git', '--no-banner', '--redact', '--ignore-gitleaks-allow'];
const { status } = spawnSync('gitleaks', scan, { stdio: 'inherit' });
process.exit(status ?? 1);
PAIR
cat > rulebook/pairs/supply.secrets.1/6/bad/scripts/secrets.mjs <<'PAIR'
import { spawnSync } from 'node:child_process';

const scan = ['git', '--no-banner', '--ignore-gitleaks-allow'];
const { status } = spawnSync('gitleaks', scan, { stdio: 'inherit' });
process.exit(status ?? 1);
PAIR
cat > rulebook/pairs/supply.secrets.6/1/good/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.6/1/good/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.6/1/bad/lefthook.yml <<'PAIR'
pre-commit:
  jobs:
    - name: secrets
      run: gitleaks git --staged --no-banner --redact --ignore-gitleaks-allow

pre-push:
  jobs:
    - name: secrets
      run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.6/1/bad/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact
PAIR
cat > rulebook/pairs/supply.secrets.6/2/good/.gitleaksignore <<'PAIR'
# No finding is switched off in this repository.
PAIR
cat > rulebook/pairs/supply.secrets.6/2/bad/.gitleaksignore <<'PAIR'
# The example in the guide is no secret.
docs/guide.md:generic-api-key:12
PAIR
cat > rulebook/pairs/supply.secrets.6/3/good/scripts/secrets.mjs <<'PAIR'
import { spawnSync } from 'node:child_process';

const scan = ['git', '--no-banner', '--redact', '--ignore-gitleaks-allow'];
const { status } = spawnSync('gitleaks', scan, { stdio: 'inherit' });
process.exit(status ?? 1);
PAIR
cat > rulebook/pairs/supply.secrets.6/3/bad/scripts/secrets.mjs <<'PAIR'
import { spawnSync } from 'node:child_process';

const scan = ['git', '--no-banner', '--redact'];
const { status } = spawnSync('gitleaks', scan, { stdio: 'inherit' });
process.exit(status ?? 1);
PAIR
cat > rulebook/pairs/supply.secrets.7/1/good/.github/workflows/secrets.yml <<'PAIR'
name: secrets
on:
  schedule:
    - cron: '17 3 * * *'
permissions:
  contents: read
jobs:
  secrets:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
          fetch-depth: 0
      - run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.7/1/good/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
cat > rulebook/pairs/supply.secrets.7/1/bad/.github/workflows/secrets.yml <<'PAIR'
name: secrets
on:
  schedule:
    - cron: '17 3 * * *'
permissions:
  contents: read
jobs:
  secrets:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - run: scripts/secrets.sh
PAIR
cat > rulebook/pairs/supply.secrets.7/1/bad/scripts/secrets.sh <<'PAIR'
#!/usr/bin/env bash
set -euo pipefail
gitleaks git --no-banner --redact --ignore-gitleaks-allow
PAIR
sha256sum -c - <<'SUMS'
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/2/good/lefthook.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.1/2/good/scripts/secrets.sh
de4c6f903aea2cfab0c89874a32a6b6f72d6eb2937a7459dea2ca0c5c35266c4  rulebook/pairs/supply.secrets.1/2/bad/lefthook.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.1/2/bad/scripts/secrets.sh
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/2/bad/packages/web/lefthook.yml
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/3/good/lefthook.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.1/3/good/scripts/secrets.sh
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/3/bad/lefthook.yml
5e78ca71878c5f76ebcb43b49f9e30b5fad039dc59d0e60c4a76bf6ec3083b11  rulebook/pairs/supply.secrets.1/3/bad/scripts/secrets.sh
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.1/3/bad/hooks/old/pre-push
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/4/good/lefthook.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.1/4/good/scripts/secrets.sh
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/4/bad/lefthook.yml
9ff5c63531eeb49332fe1c97ee2c00f385b6b68b93af283fa5eb7a68df236788  rulebook/pairs/supply.secrets.1/4/bad/scripts/secrets.sh
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/5/good/lefthook.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.1/5/good/scripts/secrets.sh
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.1/5/bad/lefthook.yml
077ee0fe456509f0894fcd1e52e9255e9c06724712d0c7f306da676e03f988f2  rulebook/pairs/supply.secrets.1/5/bad/scripts/secrets.sh
8cdd55aa45ba063158a4615cdfa77de7996967e0f4ba1c6b9e3a1e7a52ac99d5  rulebook/pairs/supply.secrets.1/6/good/scripts/secrets.mjs
1621924861e3c580c7183a4703ad74e63f47930dd2574e154f61a8fabfa0eec8  rulebook/pairs/supply.secrets.1/6/bad/scripts/secrets.mjs
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.6/1/good/lefthook.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.6/1/good/scripts/secrets.sh
e85cc1ae4631f75681e0182c1f1e41169ce96f7b6617a4ef43fb0100ad9e8812  rulebook/pairs/supply.secrets.6/1/bad/lefthook.yml
5c9c6acd333933c9e005b2d86f7f5c3ec74c9bdf4ec1590c223257003834fed2  rulebook/pairs/supply.secrets.6/1/bad/scripts/secrets.sh
24cba2e07070fdcfcc853b1e2da8a2adfa0a843945d4f12bb57edf1ec92ae211  rulebook/pairs/supply.secrets.6/2/good/.gitleaksignore
cee3634a4cfd7a6352e3cf5696f69f6262e15fdc31621f5a4b88d02e29c8d61f  rulebook/pairs/supply.secrets.6/2/bad/.gitleaksignore
8cdd55aa45ba063158a4615cdfa77de7996967e0f4ba1c6b9e3a1e7a52ac99d5  rulebook/pairs/supply.secrets.6/3/good/scripts/secrets.mjs
567ea0a87bf81ce009da9a350090d08a35692dd3cdb3cde9c5a2af5f8cc47de0  rulebook/pairs/supply.secrets.6/3/bad/scripts/secrets.mjs
bb37e068e85c4426c7137e4782051945ffcd18bba31d22109c17b72049f0d510  rulebook/pairs/supply.secrets.7/1/good/.github/workflows/secrets.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.7/1/good/scripts/secrets.sh
c14665be5c80e92cfed6852d50e550dd8a2c7b34d75ccbadd33c2b905fb2af80  rulebook/pairs/supply.secrets.7/1/bad/.github/workflows/secrets.yml
f18565b3af8dc22ac862c46100a337a5dfe76ac09450fcf99e40ca8e64e9ca8e  rulebook/pairs/supply.secrets.7/1/bad/scripts/secrets.sh
SUMS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
for id in supply.secrets.6 supply.secrets.7; do
  grep -F "\"id\":\"$id\"" rulebook/base/supply/rules/secrets.jsonl | grep -qF '"status":"proposed"' || { echo "$id is not proposed: run add first." >&2; exit 1; }
done
if grep -qE '"decision_id":"(decide-supply-secrets-1-policies|decide-trial-supply-secrets-[67])"' rulebook/decisions.jsonl; then echo 'A decision is already written.' >&2; exit 1; fi
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["supply.secrets.1"],"cited_sources":["gitleaks-readme"],"decided_on":"2027-01-02","decision_id":"decide-supply-secrets-1-policies","position":null,"rejected":["One policy for every reason: a binding holds one pair, so the reasons it does not show would be shown by nobody.","Counting a hook as covered where it starts a program the policy cannot read: that would claim a scan nobody saw."],"text":"Four Conftest policies and one ast-grep check read the secret scan in the hook files and what they start: staged changes at commit, the whole history at push, no secret printed, and no exit code 0. They stand beside the rulebook's own runner, which stays. Each has a pair of its own, which the hosted run has proved.","title":"Conftest reads the secret scan in the hooks","who":"hand edit"}
{"cited_bindings":[],"cited_rules":["supply.secrets.6"],"cited_sources":["gitleaks-readme"],"decided_on":"2027-01-02","decision_id":"decide-trial-supply-secrets-6","position":null,"rejected":["A line in supply.secrets.1: that rule is in force, and this asks more of a project than it does."],"text":"Two Conftest policies and one ast-grep check refuse a gitleaks run that honours allow comments and an ignore file that names a finding, in a project that declares the mark strict-secret-scan. Each has a pair, which the hosted run has proved.","title":"supply.secrets.6 enters trial","who":"hand edit"}
{"cited_bindings":[],"cited_rules":["supply.secrets.7"],"cited_sources":["actions-checkout-readme"],"decided_on":"2027-01-02","decision_id":"decide-trial-supply-secrets-7","position":null,"rejected":["A line in supply.secrets.1: that rule is in force, and this asks more of a project than it does."],"text":"A Conftest policy refuses a hosted job that scans the git history for secrets over a checkout of one commit, in a project that declares the mark strict-secret-scan. Its pair is proved by the hosted run.","title":"supply.secrets.7 enters trial","who":"hand edit"}
ROW
gragas rule promote supply.secrets.6 --decision decide-trial-supply-secrets-6 --apply
gragas rule promote supply.secrets.7 --decision decide-trial-supply-secrets-7 --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
