// Writes the four lockfile entries of supply.install.1 into the book: their example pairs and their Conftest
// bindings. Run from the repository root, on a tree whose lock holds Conftest.
import fs from 'node:fs'
import path from 'node:path'

const names = ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']

// What every policy reads: the text of each file, its folder, and the lockfiles by manager.
const prelude = `
items contains item if {
	some d in input
	regex.match(\`^([A-Za-z]:)?/.*/gragas-text\\.json$\`, d.path)
	item := d.contents
}

base(p) := regex.find_n(\`[^/]*$\`, p, 1)[0]

dir(p) := trim_suffix(p, base(p))

managers := {"package-lock.json": "npm", "npm-shrinkwrap.json": "npm", "pnpm-lock.yaml": "pnpm", "yarn.lock": "yarn", "bun.lock": "bun", "bun.lockb": "bun"}

locks contains i if {
	some i in items
	managers[base(i.path)]
}

manifests[p] := m if {
	some i in items
	base(i.path) == "package.json"
	p := i.path
	m := json.unmarshal(i.contents)
}
`

const oneManager = `
# The folders at or above a lockfile whose package.json names a manager: the nearest one decides.
naming(d) := {p: m.packageManager |
	some p, m in manifests
	startswith(d, dir(p))
	is_string(m.packageManager)
}

named(d) := split(naming(d)[p], "@")[0] if {
	some p, _ in naming(d)
	count(p) == max({count(q) | some q, _ in naming(d)})
}

deny contains {"msg": sprintf("%s is a lockfile of %s and packageManager names %s (supply.install.1)", [l.path, managers[base(l.path)], named(dir(l.path))]), "file": l.path} if {
	some l in locks
	named(dir(l.path)) != managers[base(l.path)]
}

deny contains {"msg": sprintf("%s and %s are lockfiles of two managers and no packageManager names one (supply.install.1)", [l.path, o.path]), "file": l.path} if {
	some l in locks
	some o in locks
	not named(dir(l.path))
	not named(dir(o.path))
	managers[base(l.path)] < managers[base(o.path)]
}
`

const noLock = `
declares(m) if {
	some kind in ["dependencies", "devDependencies", "optionalDependencies"]
	count(m[kind]) > 0
}

locked(p) if {
	some l in locks
	startswith(dir(p), dir(l.path))
}

deny contains {"msg": sprintf("%s declares dependencies and no lockfile is tracked beside or above it (supply.install.1)", [p]), "file": p} if {
	some p, m in manifests
	declares(m)
	not locked(p)
}
`

// What both "in step" policies share: a lockfile's reading gives recorded(l) and overridden(l, n).
const inStep = `
kinds := ["dependencies", "devDependencies", "optionalDependencies"]

# Where a name stands under two kinds, dependencies beats devDependencies and optionalDependencies beats both.
asked(m) := object.union_n([object.get(m, kind, {}) | some kind in ["devDependencies", "dependencies", "optionalDependencies"]])

manifest_at(l, rel) := p if {
	some p, _ in manifests
	p == concat("", [dir(l.path), rel, slash(rel), "package.json"])
}

slash("") := ""

slash(rel) := "/" if rel != ""

# pnpm records a peer it installed under dependencies, so a recorded peer is no difference.
differs(m, lock) := {n | some n, v in asked(m); object.get(lock, n, null) != v} | {n |
	some n, _ in lock
	not asked(m)[n]
	not object.get(m, "peerDependencies", {})[n]
}

deny contains {"msg": sprintf("%s and %s disagree on %s (supply.install.1)", [p, l.path, n]), "file": p} if {
	some l in compared
	some rel, lock in recorded(l)
	p := manifest_at(l, rel)
	some n in differs(manifests[p], lock)
	not overridden(l, n)
}

deny contains {"msg": sprintf("%s cannot be read (supply.install.1)", [l.path]), "file": l.path} if {
	some l in compared
	not parsed(l)
}
`

const pnpmRead = `
compared contains l if {
	some l in locks
	base(l.path) == "pnpm-lock.yaml"
}

# pnpm 11 puts a document of its own tools first; the project's lockfile is the last one.
parsed(l) := yaml.unmarshal(docs[count(docs) - 1]) if {
	base(l.path) == "pnpm-lock.yaml"
	docs := [d | some d in regex.split("(?m)^---[ \\t\\r]*$", l.contents); trim_space(d) != ""]
}

# A single project's lockfile of version 6 has no importers: its top-level maps are the root's.
# Version 5 records what was asked for elsewhere, so it is not compared.
recorded(l) := {rel: wanted |
	some key, e in object.get(parsed(l), "importers", {".": parsed(l)})
	rel := folder(key)
	wanted := {n: v.specifier | some kind in kinds; some n, v in object.get(e, kind, {})}
} if {
	base(l.path) == "pnpm-lock.yaml"
	regex.match("^[69]", sprintf("%v", [parsed(l).lockfileVersion]))
}

folder(".") := ""

folder(key) := key if key != "."

# A key of overrides is a name, with or without a range, and may stand under a parent and ">".
overridden(l, n) if {
	some key, _ in parsed(l).overrides
	regex.match(sprintf("(^|>)%s(@|$)", [n]), key)
}
`

const npmRead = `
compared contains l if {
	some l in locks
	base(l.path) in {"package-lock.json", "npm-shrinkwrap.json"}
}

parsed(l) := json.unmarshal(l.contents) if base(l.path) in {"package-lock.json", "npm-shrinkwrap.json"}

recorded(l) := {rel: wanted |
	some rel, e in parsed(l).packages
	not contains(rel, "node_modules")
	wanted := asked(e)
} if base(l.path) in {"package-lock.json", "npm-shrinkwrap.json"}

# npm refuses an override of a direct dependency that differs from what is asked, so none is skipped.
overridden(_, _) := false
`

const json = (v) => JSON.stringify(v, null, 2) + '\n'
const manifest = (more) => json({ name: 'app', version: '1.0.0', ...more })
const npmLock = (dependencies) =>
	json({ name: 'app', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'app', version: '1.0.0', dependencies } } })
const pnpmLock = (spec) =>
	`lockfileVersion: '9.0'\n\nimporters:\n\n  .:\n    dependencies:\n      left-pad:\n        specifier: ${spec}\n        version: 1.3.0\n`
const overridden = pnpmLock('1.2.0').replace('importers:', 'overrides:\n  left-pad: 1.2.0\n\nimporters:')
const uses = { dependencies: { 'left-pad': '^1.3.0' } }

const entries = [
	{
		name: 'supply_install_1_other_lockfile',
		rego: oneManager,
		pairPath: 'pnpm-lock.yaml',
		good: { 'package.json': manifest({ packageManager: 'pnpm@10.0.0' }), 'pnpm-lock.yaml': pnpmLock('^1.3.0') },
		bad: { 'package.json': manifest({ packageManager: 'npm@11.0.0' }), 'pnpm-lock.yaml': pnpmLock('^1.3.0') },
		misses:
			'Fails on a tracked lockfile of another manager than the nearest packageManager names, and, where none names one, on lockfiles of two managers anywhere in the tree, so an example folder with its own manager is failed too. Two lockfiles of one manager pass. Only the named manager is shown by an example.',
	},
	{
		name: 'supply_install_1_no_lockfile',
		rego: noLock,
		pairPath: 'package.json',
		good: { 'package.json': manifest(uses), 'package-lock.json': npmLock(uses.dependencies) },
		bad: { 'package.json': manifest(uses) },
		misses:
			'Fails on a package.json with dependencies, devDependencies or optionalDependencies and no lockfile in its folder or above, whether or not that lockfile covers it. Projects with no package.json are not judged.',
	},
	{
		name: 'supply_install_1_pnpm_out_of_step',
		rego: inStep + pnpmRead,
		pairPath: 'package.json',
		good: { 'package.json': manifest(uses), 'pnpm-lock.yaml': overridden },
		bad: { 'package.json': manifest(uses), 'pnpm-lock.yaml': pnpmLock('^1.2.0') },
		misses:
			"Compares what a pnpm-lock.yaml of version 6 or 9 records as asked for with each package.json it records. It is not an install: a locked version outside its range is not seen. A name the lockfile's own overrides names is not compared in any package, also where the key sets it only under a parent. A workspace the lockfile does not record, and older lockfiles, are not compared.",
	},
	{
		name: 'supply_install_1_npm_out_of_step',
		rego: inStep + npmRead,
		pairPath: 'package.json',
		good: { 'package.json': manifest(uses), 'package-lock.json': npmLock(uses.dependencies) },
		bad: { 'package.json': manifest(uses), 'package-lock.json': npmLock({ 'left-pad': '^1.2.0' }) },
		misses:
			'Compares what a package-lock.json or npm-shrinkwrap.json of version 2 or 3 records as asked for with each package.json it records. It is not an install: a locked version outside its range is not seen. A workspace the lockfile does not record, yarn.lock, bun.lock and version 1 are not compared.',
	},
]

const rulesFile = 'rulebook/base/supply/rules/install.jsonl'
const rows = fs.readFileSync(rulesFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const rule = rows.find((r) => r.id === 'supply.install.1')
if (rule.bindings.some((b) => b.tool === 'conftest')) throw new Error('already added')
// A Conftest entry is run over the paths of its rule's scope, so the rule gets one. It has path tags alone, so the
// rule stays in force in every project. The paths take in every file the rule names or a binding of it reads, the
// lockfiles, and the pin, which keeps a project with none of the others green.
if (rule.scopes) throw new Error('the rule has a scope already')
const read = rule.bindings.flatMap((b) => b.options.files ?? []).flatMap((g) => g.replace('*.{yml,yaml}', '*.yml **/*.yaml').split(' '))
const globs = [...new Set([...rule.files, ...read, ...[...names, '.gragas/pin.json'].map((n) => `**/${n}`)])].sort()
if (globs.some((g) => !/^[A-Za-z0-9/._*-]+$/.test(g))) throw new Error('a path the Conftest plugin takes no pattern of: ' + globs.join(' '))
const rowsOf = (name) => fs.readFileSync('rulebook/' + name, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const append = (name, more) => fs.appendFileSync('rulebook/' + name, more.map((r) => JSON.stringify(r) + '\n').join(''))
const scope = `s-${Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1}`
append('tags.jsonl', [{ description: globs.join(' '), dimension_id: 'path', tag_id: 'path.' + scope }])
append('tag_matchers.jsonl', globs.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + scope })))
append('scopes.jsonl', [{ description: `[] [${globs.map((g) => JSON.stringify(g)).join(' ')}] []`, scope_id: scope }])
append('scope_tags.jsonl', [{ is_excluded: false, scope_id: scope, tag_id: 'path.' + scope }])
rule.scopes = [scope]
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ')
if (Object.keys(rule).some((k) => !keys.includes(k))) throw new Error('a member of the rule with no place: ' + Object.keys(rule))
rows[rows.indexOf(rule)] = Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]]))

for (const e of entries) {
	const number = Math.max(0, ...rule.pairs.map((p) => p.number)) + 1
	for (const side of ['good', 'bad']) {
		const folder = path.join('rulebook/pairs', rule.id, String(number), side)
		fs.mkdirSync(folder, { recursive: true })
		for (const [name, text] of Object.entries(e[side])) fs.writeFileSync(path.join(folder, name), text)
	}
	rule.pairs.push({ number, target: 'config' })
	rule.bindings.push({
		tool: 'conftest',
		target: 'config',
		entry: e.name,
		options: { rego: `package gragas.${e.name}\n${prelude}${e.rego}`, read: 'lines' },
		severity: 'error',
		rung: 1,
		run_point: 'commit',
		pair: number,
		pair_path: e.pairPath,
		misses: e.misses,
	})
}
fs.writeFileSync(rulesFile, rows.map((r) => JSON.stringify(r)).join('\n') + '\n')
for (const e of entries) console.log(e.name, Buffer.byteLength(prelude + e.rego), 'bytes of policy')
