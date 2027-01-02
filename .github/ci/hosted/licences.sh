# supply.licences.7 and .8: the licences of npm and of pnpm packages, read by Conftest.
# Run with bash from the root of the repository. "add" writes two new rules as proposed, nineteen policies and their
# pairs. supply.licences.1 to .3 and the rulebook's own runner on them stay as they are. "promote" writes the decisions
# and puts the two new rules on trial, and runs only after the hosted run has proved every pair. It stops at the first
# thing that isn't as expected.
set -euo pipefail

# The policies. A part begins the entries that name it, below their package line.
IFS= read -r -d '' POLICIES <<'TEXT' || true
=== part sets
# The licences the rulebook allows, those a project may add with a reason, and the weak copyleft ones a dated record admits.
book := {
	"MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "BlueOak-1.0.0", "MPL-2.0",
	"CC0-1.0", "Unlicense", "PSF-2.0", "Python-2.0", "CC-BY-3.0",
}

judged := {"CC-BY-4.0", "WTFPL", "Apache-2.0 WITH LLVM-exception"}

weak := {
	"LGPL-2.1-only", "LGPL-2.1-or-later", "LGPL-3.0-only", "LGPL-3.0-or-later", "EPL-1.0", "EPL-2.0", "CDDL-1.0",
	"CDDL-1.1",
}
=== part files
# A path ends in the file's name, whatever folder the run starts in.
named(path, name) if {
	endswith(concat("", ["/", path]), concat("", ["/", name]))
	not contains(path, "node_modules/")
}

tracked(name) := [item | some item in input; named(item.path, name)]

# What the run's own script makes stands at a full path.
made(name) := [item |
	some item in input
	regex.match(`^(?:[A-Za-z]:)?/`, item.path)
	endswith(item.path, concat("", ["/", name]))
]

filled(text) if {
	is_string(text)
	trim_space(text) != ""
}
=== part own
# A project's own list, licence-list.json: "allowed" takes the place of the book's list and names only ids of it, "added"
# adds a judged licence with a reason, "shipped" is a shorter list for what ships, "own" names a scope of our own.
lists := tracked("licence-list.json")

names_own(key) if {
	some item in lists
	key in object.keys(item.contents)
}

texts(key) := {id |
	some item in lists
	some id in item.contents[key]
}

added := {row.licence |
	some item in lists
	some row in item.contents.added
	row.licence in judged
	filled(row.reason)
}

listed := book | added if not names_own("allowed")

listed := (book & texts("allowed")) | added if names_own("allowed")

to_ship := listed if not names_own("shipped")

to_ship := listed & texts("shipped") if names_own("shipped")

list_for(p) := to_ship if p.ships

list_for(p) := listed if not p.ships
=== part scope
scope_text := `^@[a-z0-9~-][a-z0-9._~-]*/$`
=== part excused
# A package of a scope of our own may say nothing of its licence. One that names a licence is judged by it.
excused(p) if {
	some item in lists
	some row in item.contents.own
	regex.match(scope_text, row.scope)
	filled(row.reason)
	startswith(p.name, row.scope)
	silent(p.licence)
}
=== part text
silent(licence) if regex.match(`(?i)^(?:|none|noassertion|unknown|unlicensed|see license in .*)$`, licence)

# SPDX text: ids, each perhaps WITH an addition, joined by AND and OR.
readable(licence) if {
	every id in regex.split(` (?:AND|OR) `, regex.replace(licence, `[()]`, "")) {
		regex.match(`^[A-Za-z0-9.+-]+(?: WITH [A-Za-z0-9.-]+)?$`, id)
		not silent(id)
	}
}
=== part satisfies
flat(text) := substring(text, 1, count(text) - 2) if regex.match(`^\([^()]*\)$`, text)

flat(text) := text if not regex.match(`^\([^()]*\)$`, text)

# Each part joined by AND has an id on the list. A text with deeper parentheses is refused, so this is never looser than SPDX.
satisfies(licence, list) if {
	readable(licence)
	every part in split(flat(licence), " AND ") {
		not regex.match(`[()]`, flat(part))
		some id in split(flat(part), " OR ")
		id in list
	}
}
=== part records
# A dated record in licence-exceptions.json names one package and one licence, and perhaps one version.
records contains {"file": item.path, "at": i, "row": row} if {
	some item in tracked("licence-exceptions.json")
	some i, row in item.contents["exceptions"]
}
=== part covers
covers(row, p) if {
	row["package"] == p.name
	row.licence == p.licence
	not "version" in object.keys(row)
}

covers(row, p) if {
	row["package"] == p.name
	row.licence == p.licence
	row.version in p.versions
}

recorded(p) if {
	some record in records
	covers(record.row, p)
}
=== part npm
rule := "supply.licences.7"

# The lock files of npm, each with its folder. Every package in one stands under node_modules.
locks contains {"file": item.path, "folder": trim_suffix(item.path, name), "packages": object.get(item.contents, "packages", {})} if {
	some name in ["package-lock.json", "npm-shrinkwrap.json"]
	some item in tracked(name)
}

installs(key) if contains(concat("", ["/", key]), "/node_modules/")

packages contains p if {
	some lock in locks
	some key, held in lock.packages
	installs(key)
	object.get(held, "link", false) != true
	p := {
		"file": lock.file,
		"name": object.get(held, "name", regex.replace(key, `^(?:.*/)?node_modules/`, "")),
		"licence": text_of(object.get(held, "license", "")),
		"versions": {object.get(held, "version", "")},
		"ships": object.get(held, "dev", false) != true,
	}
}

text_of(licence) := licence if is_string(licence)

text_of(licence) := "" if not is_string(licence)
=== part npm_folders
# The folders a lock file installs for, each with its package.json: its own and those of its workspaces.
folders contains {"lock": lock, "key": key, "held": held, "file": item.path, "manifest": item.contents} if {
	some lock in locks
	some key, held in lock.packages
	not installs(key)
	some item in tracked("package.json")
	item.path == concat("", [lock.folder, place(key), "package.json"])
}

place("") := ""

place(key) := concat("", [key, "/"]) if key != ""

# npm takes an optional dependency out of the others.
declared(manifest, kind) := object.remove(part, object.keys(optional)) if {
	kind != "optionalDependencies"
	part := object.get(manifest, kind, {})
	optional := object.get(manifest, "optionalDependencies", {})
}

declared(manifest, "optionalDependencies") := object.get(manifest, "optionalDependencies", {})
=== part rule_npm
rule := "supply.licences.7"
=== part npm_elsewhere
# A package that pnpm's list holds, in a project with both.
elsewhere(row) if {
	some item in made("pnpm-licences.json")
	some one in item.contents[row.licence]
	one.name == row["package"]
}

# Without pnpm's list nobody can say, so the record stays.
elsewhere(_) if {
	count(tracked("pnpm-lock.yaml")) > 0
	count(made("pnpm-licences.json")) != 1
}
=== part pnpm
rule := "supply.licences.8"

depth(path) := count(split(path, "/"))

# The project's lock file is the one nearest the top. Two at one depth do not settle it.
nearest := {item.path |
	some item in tracked("pnpm-lock.yaml")
	every other in tracked("pnpm-lock.yaml") { depth(item.path) <= depth(other.path) }
}

lockfile := path if {
	count(nearest) == 1
	some path in nearest
}

# pnpm may write two documents into it: its own tools first, then the project.
docs := [item.contents | some item in input; item.path == lockfile]

# The list pnpm makes in this run.
packages contains p if {
	some licence, held in made("pnpm-licences.json")[0].contents
	some one in held
	p := {
		"file": lockfile,
		"name": one.name,
		"licence": licence,
		"versions": {version | some version in one.versions},
		"ships": ships(one.name),
	}
}

name_of(key) := regex.find_all_string_submatch_n(`^(@?[^@]+)`, key, 1)[0][1]

# A package's key in the lock: its name and version, or the version alone where the name is an alias.
node(_, version) := version if version in keys

node(name, version) := concat("@", [name, version]) if not version in keys

keys := {key | some doc in docs; some key, _ in doc.snapshots}

edges := {key: {node(name, version) |
	some doc in docs
	some kind in ["dependencies", "optionalDependencies"]
	some name, version in doc.snapshots[key][kind]
} | some key in keys}

starts := {node(name, held.version) |
	some doc in docs
	some importer in doc.importers
	some kind in ["dependencies", "optionalDependencies"]
	some name, held in importer[kind]
}

shipped := {name_of(key) | some key in graph.reachable(edges, starts) | starts}

# Only a lock of version 9 says what ships. With any other, everything does.
known if {
	count(docs) > 0
	every doc in docs { regex.match(`^9(?:\.|$)`, sprintf("%v", [doc.lockfileVersion])) }
}

ships(name) := name in shipped if known

ships(_) := true if not known
=== part rule_pnpm
rule := "supply.licences.8"
=== part pnpm_elsewhere
# A package that an npm lock holds, in a project with both.
elsewhere(row) if {
	some name in ["package-lock.json", "npm-shrinkwrap.json"]
	some item in tracked(name)
	some key, held in item.contents.packages
	endswith(concat("", ["/", key]), concat("", ["/node_modules/", row["package"]]))
	held.license == row.licence
}
=== entry supply_licences_7_allow sets files own scope excused text satisfies records covers npm
deny contains {"msg": sprintf("%v: %v has the licence %v, which is not on the list, and no dated record names it", [rule, p.name, p.licence]), "file": p.file} if {
	some p in packages
	readable(p.licence)
	not satisfies(p.licence, list_for(p))
	not recorded(p)
}
=== entry supply_licences_7_spdx sets files own scope excused text npm
deny contains {"msg": sprintf("%v: %v states no licence in SPDX form, but: %v", [rule, p.name, json.marshal(p.licence)]), "file": p.file} if {
	some p in packages
	not readable(p.licence)
	not excused(p)
}
=== entry supply_licences_7_unlocked files npm
declares(manifest) if {
	some kind in ["dependencies", "devDependencies", "optionalDependencies"]
	count(manifest[kind]) > 0
}

# The folders a lock file serves are its own and those below it.
locked(path) if {
	some lock in locks
	startswith(path, lock.folder)
}

# Another package manager serves the folder.
another(path) if {
	some item in tracked("pnpm-lock.yaml")
	startswith(path, trim_suffix(item.path, "pnpm-lock.yaml"))
}

another(path) if {
	some item in tracked("package.json")
	startswith(path, trim_suffix(item.path, "package.json"))
	regex.match(`^(?:pnpm|yarn|bun)@`, item.contents.packageManager)
}

bare contains item.path if {
	some item in tracked("package.json")
	declares(item.contents)
	not locked(item.path)
	not another(item.path)
}

deny contains {"msg": sprintf("%v: %v declares packages, and no lock file of npm lies beside or above it", [rule, path]), "file": path} if some path in bare

# The mark is declared, and there is nothing to read.
deny contains {"msg": sprintf("%v: the project has no lock file of npm", [rule]), "file": path} if {
	count(locks) == 0
	count(bare) == 0
	path := min({item.path | some name in ["package.json", "pin.json"]; some item in tracked(name)})
}
=== entry supply_licences_7_absent files npm npm_folders
deny contains {"msg": sprintf("%v: %v declares %v, and the lock file holds no such package", [rule, folder.file, name]), "file": folder.lock.file} if {
	some folder in folders
	some kind in ["dependencies", "devDependencies"]
	some name, _ in declared(folder.manifest, kind)
	not holds(folder, name)
}

holds(folder, name) if {
	some at in ["", place(folder.key)]
	concat("", [at, "node_modules/", name]) in object.keys(folder.lock.packages)
}

deny contains {"msg": sprintf("%v: the lock file lists no packages with their licences: it is of an older form, or empty", [rule]), "file": lock.file} if {
	some lock in locks
	not "" in object.keys(lock.packages)
}
=== entry supply_licences_7_stale files npm npm_folders
deny contains {"msg": sprintf("%v: the lock file was made from other %v than %v declares", [rule, kind, folder.file]), "file": folder.lock.file} if {
	some folder in folders
	some kind in ["dependencies", "devDependencies", "optionalDependencies"]
	declared(folder.manifest, kind) != declared(folder.held, kind)
}
=== entry supply_licences_7_expired files records rule_npm
deny contains {"msg": sprintf("%v: the record of %v ended after %v", [rule, record.row["package"], record.row.expires]), "file": record.file} if {
	some record in records
	is_string(record.row.expires)
	some item in made("today.json")
	record.row.expires < item.contents.today
}

deny contains {"msg": sprintf("%v: the run gives no day, so no record can be judged", [rule]), "file": record.file} if {
	some record in records
	count(made("today.json")) != 1
}
=== entry supply_licences_7_ships files records covers npm
deny contains {"msg": sprintf("%v: %v ships, and a record covers a development dependency alone", [rule, p.name]), "file": record.file} if {
	some record in records
	some p in packages
	covers(record.row, p)
	p.ships
}
=== entry supply_licences_7_record sets files records rule_npm
fields := {"package", "licence", "expires", "reason"}

whole(row) if {
	object.keys(row) - {"version"} == fields
	every _, text in row { filled(text) }
}

is_day(text) if {
	regex.match(`^\d{4}-\d{2}-\d{2}$`, text)
	time.parse_ns("2006-01-02", text)
}

faults(row) := {"it holds package, licence, expires and reason, perhaps a version, each as text, and nothing else"} if not whole(row)

faults(row) := {fault | some fault, found in {
	"it names a pattern, not one package": regex.match(`[*?]`, row["package"]),
	"no record admits this licence": not_admitted(row.licence),
	"its end is not a day": not_day(row.expires),
}; found} if whole(row)

not_admitted(licence) := false if licence in ((book | judged) | weak)

not_admitted(licence) := true if not licence in ((book | judged) | weak)

not_day(text) := false if is_day(text)

not_day(text) := true if not is_day(text)

deny contains {"msg": sprintf("%v: record %v: %v", [rule, record.at + 1, fault]), "file": record.file} if {
	some record in records
	some fault in faults(record.row)
}

deny contains {"msg": sprintf("%v: record %v is a second one for %v", [rule, later.at + 1, later.row["package"]]), "file": later.file} if {
	some first in records
	some later in records
	first.at < later.at
	first.row["package"] == later.row["package"]
	object.get(first.row, "version", "") in {"", object.get(later.row, "version", "")}
}

deny contains {"msg": sprintf("%v: record %v is a second one for %v", [rule, later.at + 1, later.row["package"]]), "file": later.file} if {
	some first in records
	some later in records
	first.at < later.at
	first.row["package"] == later.row["package"]
	not "version" in object.keys(later.row)
}

deny contains {"msg": sprintf("%v: the file holds no list named exceptions", [rule]), "file": item.path} if {
	some item in tracked("licence-exceptions.json")
	not holds_list(item.contents)
}

holds_list(contents) if is_array(contents["exceptions"])

deny contains {"msg": sprintf("%v: a project keeps its records in one file", [rule]), "file": item.path} if {
	some item in tracked("licence-exceptions.json")
	some other in tracked("licence-exceptions.json")
	other.path < item.path
}
=== entry supply_licences_7_unused files records covers npm npm_elsewhere
deny contains {"msg": sprintf("%v: no package needs the record of %v under %v", [rule, record.row["package"], record.row.licence]), "file": record.file} if {
	some record in records
	not used(record.row)
}

used(row) if {
	some p in packages
	covers(row, p)
}

used(row) if elsewhere(row)
=== entry supply_licences_7_list sets files own scope rule_npm
keys_known := {"allowed", "added", "shipped", "own"}

wrong contains [item.path, "a project keeps one list"] if {
	some item in lists
	some other in lists
	other.path < item.path
}

wrong contains [item.path, "it is an object with allowed, added, shipped or own, and nothing else"] if {
	some item in lists
	not good_keys(item.contents)
}

good_keys(contents) if {
	count(object.keys(contents)) > 0
	object.keys(contents) - keys_known == set()
}

wrong contains [item.path, sprintf("%v is a list with something in it", [key])] if {
	some item in lists
	some key in keys_known & object.keys(item.contents)
	not full(item.contents[key])
}

full(list) if {
	is_array(list)
	count(list) > 0
}

wrong contains [item.path, sprintf("allowed: %v is not on the rulebook's list", [json.marshal(id)])] if {
	some item in lists
	some id in item.contents.allowed
	not id in book
}

wrong contains [item.path, sprintf("shipped: %v is not on the project's list", [json.marshal(id)])] if {
	some item in lists
	some id in item.contents.shipped
	not id in listed
}

wrong contains [item.path, sprintf("added: %v is not a licence the rulebook has judged, with a reason, and nothing else", [json.marshal(row)])] if {
	some item in lists
	some row in item.contents.added
	not good_added(row)
}

good_added(row) if {
	object.keys(row) == {"licence", "reason"}
	row.licence in judged
	filled(row.reason)
}

wrong contains [item.path, sprintf("own: %v is not a scope such as @name/, with a reason, and nothing else", [json.marshal(row)])] if {
	some item in lists
	some row in item.contents.own
	not good_own(row)
}

good_own(row) if {
	object.keys(row) == {"scope", "reason"}
	regex.match(scope_text, row.scope)
	filled(row.reason)
}

deny contains {"msg": sprintf("%v: %v", [rule, why]), "file": path} if some [path, why] in wrong
=== entry supply_licences_8_allow sets files own scope excused text satisfies records covers pnpm
deny contains {"msg": sprintf("%v: %v has the licence %v, which is not on the list, and no dated record names it", [rule, p.name, p.licence]), "file": p.file} if {
	some p in packages
	readable(p.licence)
	not satisfies(p.licence, list_for(p))
	not recorded(p)
}
=== entry supply_licences_8_spdx sets files own scope excused text pnpm
deny contains {"msg": sprintf("%v: %v states no licence in SPDX form, but: %v", [rule, p.name, json.marshal(p.licence)]), "file": p.file} if {
	some p in packages
	not readable(p.licence)
	not excused(p)
}
=== entry supply_licences_8_absent files pnpm
# A finding names a file of the project, the lock file where there is one.
place := lockfile

place := min({item.path | some name in ["pnpm-lock.yaml", "package.json", "pin.json"]; some item in tracked(name)}) if not lockfile

deny contains {"msg": sprintf("%v: no one pnpm-lock.yaml is nearest the top", [rule]), "file": place} if not lockfile

deny contains {"msg": sprintf("%v: the run gives no licence list, or an empty one: is anything installed?", [rule]), "file": lockfile} if count(packages) == 0

folder := trim_suffix(lockfile, "pnpm-lock.yaml")

importers contains {"key": key, "file": file} if {
	some doc in docs
	some key, _ in doc.importers
	not startswith(key, "..")
	file := concat("", [folder, trim_prefix(concat("", [key, "/package.json"]), "./")])
}

manifests := {item.path: item.contents | some item in tracked("package.json")}

deny contains {"msg": sprintf("%v: the lock file names no folder it installs for", [rule]), "file": lockfile} if count(importers) == 0

deny contains {"msg": sprintf("%v: the lock file names the folder %v, which has no package.json", [rule, importer.key]), "file": lockfile} if {
	some importer in importers
	not importer.file in object.keys(manifests)
}

deny contains {"msg": sprintf("%v: %v declares %v, and pnpm's list does not hold it: is it installed?", [rule, importer.file, name]), "file": lockfile} if {
	some importer in importers
	manifest := manifests[importer.file]
	some kind in ["dependencies", "devDependencies"]
	some name, spec in manifest[kind]
	not name in object.keys(object.get(manifest, "optionalDependencies", {}))
	not regex.match(`^(?:link|workspace):`, spec)
	not real_name(name, spec) in {p.name | some p in packages}
}

real_name(name, spec) := name if not startswith(spec, "npm:")

real_name(_, spec) := name_of(trim_prefix(spec, "npm:")) if startswith(spec, "npm:")
=== entry supply_licences_8_patched sets files own text satisfies pnpm
copyleft := weak | {"MPL-2.0"}

# A weak copyleft licence passes only for a package used as published.
deny contains {"msg": sprintf("%v: %v is patched, and %v passes only for a package used as published", [rule, p.name, p.licence]), "file": p.file} if {
	some p in packages
	some doc in docs
	some key, _ in doc.patchedDependencies
	name_of(key) == p.name
	some id in regex.split(` (?:AND|OR) `, regex.replace(p.licence, `[()]`, ""))
	id in copyleft
	not satisfies(p.licence, list_for(p) - copyleft)
}
=== entry supply_licences_8_expired files records rule_pnpm
deny contains {"msg": sprintf("%v: the record of %v ended after %v", [rule, record.row["package"], record.row.expires]), "file": record.file} if {
	some record in records
	is_string(record.row.expires)
	some item in made("today.json")
	record.row.expires < item.contents.today
}

deny contains {"msg": sprintf("%v: the run gives no day, so no record can be judged", [rule]), "file": record.file} if {
	some record in records
	count(made("today.json")) != 1
}
=== entry supply_licences_8_ships files records covers pnpm
deny contains {"msg": sprintf("%v: %v ships, and a record covers a development dependency alone", [rule, p.name]), "file": record.file} if {
	some record in records
	some p in packages
	covers(record.row, p)
	p.ships
}
=== entry supply_licences_8_record sets files records rule_pnpm
fields := {"package", "licence", "expires", "reason"}

whole(row) if {
	object.keys(row) - {"version"} == fields
	every _, text in row { filled(text) }
}

is_day(text) if {
	regex.match(`^\d{4}-\d{2}-\d{2}$`, text)
	time.parse_ns("2006-01-02", text)
}

faults(row) := {"it holds package, licence, expires and reason, perhaps a version, each as text, and nothing else"} if not whole(row)

faults(row) := {fault | some fault, found in {
	"it names a pattern, not one package": regex.match(`[*?]`, row["package"]),
	"no record admits this licence": not_admitted(row.licence),
	"its end is not a day": not_day(row.expires),
}; found} if whole(row)

not_admitted(licence) := false if licence in ((book | judged) | weak)

not_admitted(licence) := true if not licence in ((book | judged) | weak)

not_day(text) := false if is_day(text)

not_day(text) := true if not is_day(text)

deny contains {"msg": sprintf("%v: record %v: %v", [rule, record.at + 1, fault]), "file": record.file} if {
	some record in records
	some fault in faults(record.row)
}

deny contains {"msg": sprintf("%v: record %v is a second one for %v", [rule, later.at + 1, later.row["package"]]), "file": later.file} if {
	some first in records
	some later in records
	first.at < later.at
	first.row["package"] == later.row["package"]
	object.get(first.row, "version", "") in {"", object.get(later.row, "version", "")}
}

deny contains {"msg": sprintf("%v: record %v is a second one for %v", [rule, later.at + 1, later.row["package"]]), "file": later.file} if {
	some first in records
	some later in records
	first.at < later.at
	first.row["package"] == later.row["package"]
	not "version" in object.keys(later.row)
}

deny contains {"msg": sprintf("%v: the file holds no list named exceptions", [rule]), "file": item.path} if {
	some item in tracked("licence-exceptions.json")
	not holds_list(item.contents)
}

holds_list(contents) if is_array(contents["exceptions"])

deny contains {"msg": sprintf("%v: a project keeps its records in one file", [rule]), "file": item.path} if {
	some item in tracked("licence-exceptions.json")
	some other in tracked("licence-exceptions.json")
	other.path < item.path
}
=== entry supply_licences_8_unused files records covers pnpm pnpm_elsewhere
deny contains {"msg": sprintf("%v: no package needs the record of %v under %v", [rule, record.row["package"], record.row.licence]), "file": record.file} if {
	some record in records
	not used(record.row)
}

used(row) if {
	some p in packages
	covers(row, p)
}

used(row) if elsewhere(row)
=== entry supply_licences_8_list sets files own scope rule_pnpm
keys_known := {"allowed", "added", "shipped", "own"}

wrong contains [item.path, "a project keeps one list"] if {
	some item in lists
	some other in lists
	other.path < item.path
}

wrong contains [item.path, "it is an object with allowed, added, shipped or own, and nothing else"] if {
	some item in lists
	not good_keys(item.contents)
}

good_keys(contents) if {
	count(object.keys(contents)) > 0
	object.keys(contents) - keys_known == set()
}

wrong contains [item.path, sprintf("%v is a list with something in it", [key])] if {
	some item in lists
	some key in keys_known & object.keys(item.contents)
	not full(item.contents[key])
}

full(list) if {
	is_array(list)
	count(list) > 0
}

wrong contains [item.path, sprintf("allowed: %v is not on the rulebook's list", [json.marshal(id)])] if {
	some item in lists
	some id in item.contents.allowed
	not id in book
}

wrong contains [item.path, sprintf("shipped: %v is not on the project's list", [json.marshal(id)])] if {
	some item in lists
	some id in item.contents.shipped
	not id in listed
}

wrong contains [item.path, sprintf("added: %v is not a licence the rulebook has judged, with a reason, and nothing else", [json.marshal(row)])] if {
	some item in lists
	some row in item.contents.added
	not good_added(row)
}

good_added(row) if {
	object.keys(row) == {"licence", "reason"}
	row.licence in judged
	filled(row.reason)
}

wrong contains [item.path, sprintf("own: %v is not a scope such as @name/, with a reason, and nothing else", [json.marshal(row)])] if {
	some item in lists
	some row in item.contents.own
	not good_own(row)
}

good_own(row) if {
	object.keys(row) == {"scope", "reason"}
	regex.match(scope_text, row.scope)
	filled(row.reason)
}

deny contains {"msg": sprintf("%v: %v", [rule, why]), "file": path} if some [path, why] in wrong
TEXT
export POLICIES

IFS= read -r -d '' DATA <<'TEXT' || true
{
 "marks": {
  "supply.licences.7": {
   "tag": "npm-licences",
   "description": "A project that has the licences of its npm packages judged from the lock file, so the rule that holds it to that binds it."
  },
  "supply.licences.8": {
   "tag": "pnpm-licences",
   "description": "A project that has the licences of its pnpm packages judged from pnpm's own list, so the rule that holds it to that binds it."
  }
 },
 "globs": [
  "**/package-lock.json",
  "**/npm-shrinkwrap.json",
  "**/pnpm-lock.yaml",
  "**/package.json",
  "**/licence-exceptions.json",
  "**/licence-list.json",
  "**/.gragas/pin.json"
 ],
 "sources": [
  {
   "kind": "vendor-document",
   "locator": "url:https://docs.npmjs.com/cli/v11/configuring-npm/package-lock-json/",
   "source_id": "npm-package-lock",
   "title": "npm Docs: package-lock.json",
   "verified": "2027-01-02"
  },
  {
   "kind": "vendor-document",
   "locator": "url:https://pnpm.io/cli/licenses",
   "source_id": "pnpm-licenses",
   "title": "pnpm: pnpm licenses",
   "verified": "2027-01-02"
  },
  {
   "kind": "vendor-document",
   "locator": "url:https://spdx.github.io/spdx-spec/v3.0.1/annexes/spdx-license-expressions/",
   "source_id": "spdx-licence-expressions",
   "title": "SPDX specification: license expressions",
   "verified": "2027-01-02"
  }
 ],
 "entries": [
  {
   "entry": "supply_licences_7_allow",
   "rule": "supply.licences.7",
   "pair": 1,
   "pair_path": "package-lock.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_spdx",
   "rule": "supply.licences.7",
   "pair": 2,
   "pair_path": "package-lock.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_unlocked",
   "rule": "supply.licences.7",
   "pair": 3,
   "pair_path": "docs/package.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_absent",
   "rule": "supply.licences.7",
   "pair": 4,
   "pair_path": "package-lock.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_stale",
   "rule": "supply.licences.7",
   "pair": 5,
   "pair_path": "package-lock.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_expired",
   "rule": "supply.licences.7",
   "pair": 6,
   "pair_path": "licence-exceptions.json",
   "options": {
    "today": true
   }
  },
  {
   "entry": "supply_licences_7_ships",
   "rule": "supply.licences.7",
   "pair": 7,
   "pair_path": "licence-exceptions.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_record",
   "rule": "supply.licences.7",
   "pair": 8,
   "pair_path": "licence-exceptions.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_unused",
   "rule": "supply.licences.7",
   "pair": 9,
   "pair_path": "licence-exceptions.json",
   "options": {}
  },
  {
   "entry": "supply_licences_7_list",
   "rule": "supply.licences.7",
   "pair": 10,
   "pair_path": "licence-list.json",
   "options": {}
  },
  {
   "entry": "supply_licences_8_allow",
   "rule": "supply.licences.8",
   "pair": 1,
   "pair_path": "pnpm-lock.yaml",
   "options": {
    "list": "pnpm-licences"
   }
  },
  {
   "entry": "supply_licences_8_spdx",
   "rule": "supply.licences.8",
   "pair": 2,
   "pair_path": "pnpm-lock.yaml",
   "options": {
    "list": "pnpm-licences"
   }
  },
  {
   "entry": "supply_licences_8_absent",
   "rule": "supply.licences.8",
   "pair": 3,
   "pair_path": "pnpm-lock.yaml",
   "options": {
    "list": "pnpm-licences"
   }
  },
  {
   "entry": "supply_licences_8_patched",
   "rule": "supply.licences.8",
   "pair": 4,
   "pair_path": "pnpm-lock.yaml",
   "options": {
    "list": "pnpm-licences"
   }
  },
  {
   "entry": "supply_licences_8_expired",
   "rule": "supply.licences.8",
   "pair": 5,
   "pair_path": "licence-exceptions.json",
   "options": {
    "today": true
   }
  },
  {
   "entry": "supply_licences_8_ships",
   "rule": "supply.licences.8",
   "pair": 6,
   "pair_path": "licence-exceptions.json",
   "options": {
    "list": "pnpm-licences"
   }
  },
  {
   "entry": "supply_licences_8_record",
   "rule": "supply.licences.8",
   "pair": 7,
   "pair_path": "licence-exceptions.json",
   "options": {}
  },
  {
   "entry": "supply_licences_8_unused",
   "rule": "supply.licences.8",
   "pair": 8,
   "pair_path": "licence-exceptions.json",
   "options": {
    "list": "pnpm-licences"
   }
  },
  {
   "entry": "supply_licences_8_list",
   "rule": "supply.licences.8",
   "pair": 9,
   "pair_path": "licence-list.json",
   "options": {}
  }
 ],
 "misses": {
  "supply_licences_7_allow": "Go modules are not read. The licence is the one the lock file states: it is not compared with the package's own files. A patched or vendored copy of a weak copyleft package is not seen. An expression with parentheses inside parentheses is refused. A package the lock marks as optional or as both kinds counts as shipped.",
  "supply_licences_7_spdx": "Go modules are not read. The licence is the one the lock file states: it is not compared with the package's own files. The form is checked, not that the SPDX list holds the id: the allow entry refuses an unknown one. A licence guessed from a file has no way past but the scope of our own.",
  "supply_licences_7_unlocked": "Go modules are not read. A package.json below the folder of a lock file counts as served by it, though the lock does not name it. One below a pnpm lock is for pnpm, and one that names pnpm, yarn or bun as its package manager is for that tool.",
  "supply_licences_7_absent": "Go modules are not read. What the lock names, not what stands in node_modules. Optional and peer dependencies are not asked for.",
  "supply_licences_7_stale": "Go modules are not read. The three kinds of dependencies as they are declared, compared as text. Changed overrides and a lock file edited by hand in both places are not seen.",
  "supply_licences_7_expired": "How far ahead the day lies is not judged. The day is that of the run, in UTC, and a record holds through its last day.",
  "supply_licences_7_ships": "Go modules are not read. The licence is the one the lock file states: it is not compared with the package's own files. The lock says what ships: a package without its mark for development does. One that a build bundles though it is declared for development is not seen.",
  "supply_licences_7_record": "The form, the licence and a second record alone: whether the reason is true is for the review. The rulebook's own runner refuses a record that names a version, as long as it stands.",
  "supply_licences_7_unused": "Go modules are not read. The licence is the one the lock file states: it is not compared with the package's own files. Silent where a pnpm lock stands beside it and the run has no list of pnpm, since the record may be for that.",
  "supply_licences_7_list": "A list outside licence-list.json is not read. Whether a reason is true, and whether an added licence is needed, is for the review.",
  "supply_licences_8_allow": "Go modules are not read. Only what pnpm lists on the system the run is on: a package made for another system is not in it. The list is of the lock file nearest the top, and another below it is not read. An expression with parentheses inside parentheses is refused. What ships is read from a lock of version 9; with any other, every package counts as shipped.",
  "supply_licences_8_spdx": "Go modules are not read. Only what pnpm lists on the system the run is on: a package made for another system is not in it. The list is of the lock file nearest the top, and another below it is not read. The form is checked, not that the SPDX list holds the id: the allow entry refuses an unknown one. A licence guessed from a file has no way past but the scope of our own.",
  "supply_licences_8_absent": "Go modules are not read. The folders the lock file names alone. Optional and peer dependencies are not asked for, and a package from a folder, an archive or git is looked for under the name it is declared by.",
  "supply_licences_8_patched": "Go modules are not read. Only what pnpm lists on the system the run is on: a package made for another system is not in it. The list is of the lock file nearest the top, and another below it is not read. Patches the lock file names. One put in by another tool, a fork and a vendored copy are not seen.",
  "supply_licences_8_expired": "How far ahead the day lies is not judged. The day is that of the run, in UTC, and a record holds through its last day.",
  "supply_licences_8_ships": "Go modules are not read. Only what pnpm lists on the system the run is on: a package made for another system is not in it. The list is of the lock file nearest the top, and another below it is not read. What ships is read from a lock of version 9; with any other, every package counts as shipped. One that a build bundles though it is declared for development is not seen.",
  "supply_licences_8_record": "The form, the licence and a second record alone: whether the reason is true is for the review. The rulebook's own runner refuses a record that names a version, as long as it stands.",
  "supply_licences_8_unused": "Go modules are not read. Only what pnpm lists on the system the run is on: a package made for another system is not in it. The list is of the lock file nearest the top, and another below it is not read. A record for a package of an npm lock in the same project counts as used.",
  "supply_licences_8_list": "A list outside licence-list.json is not read. Whether a reason is true, and whether an added licence is needed, is for the review."
 },
 "fresh": {
  "supply.licences.7": {
   "statement": "Install an npm package only when the lock file states an SPDX licence for it that the project's list allows, or a dated exception names that development dependency.",
   "reasoning": {
    "definition": "The lock file of npm states the licence of every package it installs, so the check needs no installed tree. A package without one, a declared package the lock file lacks, and a lock file made from other versions than package.json declares each fail. The list is the one the rulebook holds. A project may keep its own in licence-list.json: allowed is a shorter one, added takes a licence the rulebook has judged, with a reason, shipped is a shorter list still for what ships, and own names a scope of its own packages, which may state no licence. A dated exception stands in licence-exceptions.json with package, licence, expires and reason. It admits one package under one licence, for development alone, and it is taken out when no package needs it. The rule binds a project that declares the mark npm-licences.",
    "pros": [
     "The lock file is in git, so a licence that changes with an update shows in the same commit.",
     "A check that reads only an installed tree is green where nothing was installed."
    ],
    "cons": [
     "Where the mark is declared, the policies end the run red while the rule is on trial too, since the tool has no softer level for a policy that refuses.",
     "A lock file of an older form holds no licences: npm has to write it anew."
    ]
   },
   "sources": [
    {
     "ref": "npm-package-lock",
     "where": "packages: a map from package locations to an object with version, license, dev, optional and link",
     "backs": "statement"
    },
    {
     "ref": "spdx-licence-expressions",
     "where": "the form of an expression: an id, WITH an exception, joined by AND and OR",
     "backs": "statement"
    }
   ]
  },
  "supply.licences.8": {
   "statement": "Install a pnpm package only when pnpm's licence list states an SPDX licence for it that the project's list allows, or a dated exception names that development dependency.",
   "reasoning": {
    "definition": "The list comes from pnpm licenses list, which the run makes itself from the installed packages. An empty list, a package pnpm finds no licence for, and a declared package the list lacks each fail. A package the lock file patches may not be under a weak copyleft licence. The list is the one the rulebook holds. A project may keep its own in licence-list.json: allowed is a shorter one, added takes a licence the rulebook has judged, with a reason, shipped is a shorter list still for what ships, and own names a scope of its own packages, which may state no licence. A dated exception stands in licence-exceptions.json with package, licence, expires and reason. It admits one package under one licence, for development alone, and it is taken out when no package needs it. The rule binds a project that declares the mark pnpm-licences.",
    "pros": [
     "pnpm is the one that installed the packages, so it lists those of its own layout, which other tools miss.",
     "The run makes the list itself, so an old one in the repository cannot stand in for it."
    ],
    "cons": [
     "Where the mark is declared, the policies end the run red while the rule is on trial too, since the tool has no softer level for a policy that refuses.",
     "The project needs pnpm and its installed packages where the check runs."
    ]
   },
   "sources": [
    {
     "ref": "pnpm-licenses",
     "where": "pnpm licenses list: displays the licences of the installed packages, with --json as JSON",
     "backs": "statement"
    },
    {
     "ref": "spdx-licence-expressions",
     "where": "the form of an expression: an id, WITH an exception, joined by AND and OR",
     "backs": "statement"
    }
   ]
  }
 }
}
TEXT
export DATA

# rows check | rows source | rows rest: every mode works its change out first, and stops before it writes anything when
# one thing isn't as expected. "source" writes the three sources, which the commands below ask for.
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

// The tool this needs is locked.
const lock = JSON.parse(read('plugins/lock.json'));
assert.ok(lock.plugins.some((p) => p.name === 'conftest' && p.version === '5.0.0'), 'plugins/lock.json holds no conftest 5.0.0');
assert.ok(read('tools.yaml').includes('\n  conftest@5.0.0: '), 'tools.yaml has no line for conftest 5.0.0');
assert.ok(rowsOf('tools.jsonl').some((r) => r.tool_id === 'conftest'), 'tools.jsonl has no conftest');

// The policies, each with the parts it names.
const parts = {};
const regos = {};
for (const block of process.env.POLICIES.split(/^=== /m).slice(1)) {
  const [, kind, name, uses, body] = block.match(/^(part|entry) (\w+)((?: \w+)*)\n([\s\S]*)$/);
  if (kind === 'part') parts[name] = body;
  else regos[name] = ['package gragas.' + name + '\n', ...uses.split(' ').filter(Boolean).map((p) => { assert.ok(parts[p], p); return parts[p]; }), body].join('\n');
}
assert.deepEqual(Object.keys(regos).sort(), data.entries.map((e) => e.entry).sort());
assert.deepEqual(Object.keys(data.misses).sort(), data.entries.map((e) => e.entry).sort());

const book = 'rulebook/base/supply/rules/licences.jsonl';
const lines = read(book).split('\n').filter(Boolean);
const rules = lines.map((l) => JSON.parse(l));
const ruleOf = (id) => rules.find((r) => r.id === id);
for (const n of [1, 2, 3]) assert.equal(ruleOf('supply.licences.' + n)?.status, 'active', 'supply.licences.' + n + ' is not in force');
const fresh = Object.keys(data.fresh);
if (mode === 'rest') {
  for (const id of fresh) {
    assert.equal(ruleOf(id)?.status, 'proposed', id + ' is not proposed');
    assert.equal(ruleOf(id).statement, data.fresh[id].statement);
    assert.ok(!ruleOf(id).bindings?.length, id + ' has a binding');
  }
} else assert.deepEqual(fresh.filter(ruleOf), []);

if (mode !== 'rest') {
  append('sources.jsonl', data.sources, 'source_id');
} else {
  // Each rule has a scope of its own: the same files, and its own mark, so it binds a project that declares that mark.
  // The files are what the policies read. Every project has a pin.json, so one with none of the others has a file too,
  // and the entry that asks for a lock file can say so.
  const last = Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2))));
  const place = Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === 'mark').map((t) => t.position));
  const scopes = fresh.map((id, i) => ({ id, scope: 's-' + (last + 1 + i), mark: data.marks[id], at: place + 1 + i }));
  append('tags.jsonl', [
    ...scopes.map(({ mark, at }) => ({ description: mark.description, dimension_id: 'mark', name: mark.tag, position: at, tag_id: mark.tag })),
    ...scopes.map(({ scope }) => ({ description: data.globs.join(' '), dimension_id: 'path', tag_id: 'path.' + scope })),
  ], 'tag_id');
  append('tag_matchers.jsonl', scopes.flatMap(({ scope }) => data.globs.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + scope }))), 'tag_id');
  const words = (list) => list.map((g) => JSON.stringify(g)).join(' ');
  append('scopes.jsonl', scopes.map(({ scope, mark }) => ({ description: '[] [' + words(data.globs) + '] [' + words([mark.tag]) + ']', scope_id: scope })), 'scope_id');
  append('scope_tags.jsonl', scopes.flatMap(({ scope, mark }) => [mark.tag, 'path.' + scope].map((tag_id) => ({ is_excluded: false, scope_id: scope, tag_id }))), 'scope_id');

  const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
  for (const { id, scope } of scopes) {
    const rule = ruleOf(id);
    const mine = data.entries.filter((e) => e.rule === id).map((e) => ({
      tool: 'conftest', target: 'config', entry: e.entry, options: { rego: regos[e.entry], ...e.options },
      severity: 'error', rung: 2, run_point: 'commit', pair: e.pair, pair_path: e.pair_path, misses: data.misses[e.entry],
    }));
    Object.assign(rule, {
      files: ['repository'], scopes: [scope], tags: ['base', 'supply', 'supply.licences', 'subject.libraries-releases'],
      reasoning: data.fresh[id].reasoning, sources: data.fresh[id].sources,
      relations: { relates: ['supply.licences.1', 'supply.licences.2', 'supply.licences.3'] },
      pairs: mine.map((b) => ({ number: b.pair, target: b.target })), bindings: mine,
    });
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
for id in supply.licences.1 supply.licences.2 supply.licences.3; do
  grep -qxF "$id" rulebook/ids.lock || { echo "$id is not there." >&2; exit 1; }
done
for id in supply.licences.7 supply.licences.8; do
  if grep -qxF "$id" rulebook/ids.lock; then echo "$id is taken." >&2; exit 1; fi
  [ ! -e "rulebook/pairs/$id" ] || { echo "pairs of $id are there already." >&2; exit 1; }
done
for mark in npm-licences pnpm-licences; do
  if grep -qF "\"tag_id\":\"$mark\"" rulebook/tags.jsonl; then echo "The mark $mark is taken." >&2; exit 1; fi
done
rows check

# 1. The sources, the two new rules by their command, then the rest of the rows
rows source
gragas rule new --concern supply.licences --strength must --source npm-package-lock --statement "Install an npm package only when the lock file states an SPDX licence for it that the project's list allows, or a dated exception names that development dependency." --apply
gragas rule new --concern supply.licences --strength must --source pnpm-licenses --statement "Install a pnpm package only when pnpm's licence list states an SPDX licence for it that the project's list allows, or a dated exception names that development dependency." --apply
grep -qxF supply.licences.7 rulebook/ids.lock
grep -qxF supply.licences.8 rulebook/ids.lock
rows rest

# 2. The pairs. Each is a small project with made-up packages. today.json and pnpm-licences.json stand for what the run makes.
mkdir -p rulebook/pairs/supply.licences.7/1/bad \
  rulebook/pairs/supply.licences.7/1/good \
  rulebook/pairs/supply.licences.7/10/bad \
  rulebook/pairs/supply.licences.7/10/good \
  rulebook/pairs/supply.licences.7/2/bad \
  rulebook/pairs/supply.licences.7/2/good \
  rulebook/pairs/supply.licences.7/3/bad/docs \
  rulebook/pairs/supply.licences.7/3/bad/web \
  rulebook/pairs/supply.licences.7/3/good/docs \
  rulebook/pairs/supply.licences.7/3/good/web \
  rulebook/pairs/supply.licences.7/4/bad \
  rulebook/pairs/supply.licences.7/4/good \
  rulebook/pairs/supply.licences.7/5/bad \
  rulebook/pairs/supply.licences.7/5/good \
  rulebook/pairs/supply.licences.7/6/bad \
  rulebook/pairs/supply.licences.7/6/good \
  rulebook/pairs/supply.licences.7/7/bad \
  rulebook/pairs/supply.licences.7/7/good \
  rulebook/pairs/supply.licences.7/8/bad \
  rulebook/pairs/supply.licences.7/8/good \
  rulebook/pairs/supply.licences.7/9/bad \
  rulebook/pairs/supply.licences.7/9/good \
  rulebook/pairs/supply.licences.8/1/bad \
  rulebook/pairs/supply.licences.8/1/good \
  rulebook/pairs/supply.licences.8/2/bad \
  rulebook/pairs/supply.licences.8/2/good \
  rulebook/pairs/supply.licences.8/3/bad \
  rulebook/pairs/supply.licences.8/3/good \
  rulebook/pairs/supply.licences.8/4/bad \
  rulebook/pairs/supply.licences.8/4/good \
  rulebook/pairs/supply.licences.8/5/bad \
  rulebook/pairs/supply.licences.8/5/good \
  rulebook/pairs/supply.licences.8/6/bad \
  rulebook/pairs/supply.licences.8/6/good \
  rulebook/pairs/supply.licences.8/7/bad \
  rulebook/pairs/supply.licences.8/7/good \
  rulebook/pairs/supply.licences.8/8/bad \
  rulebook/pairs/supply.licences.8/8/good \
  rulebook/pairs/supply.licences.8/9/bad \
  rulebook/pairs/supply.licences.8/9/good
cat > rulebook/pairs/supply.licences.7/1/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/1/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/1/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/1/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/1/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    },
    "node_modules/example-charts": {
      "version": "1.0.0",
      "license": "GPL-3.0-only"
    },
    "node_modules/example-fonts": {
      "version": "1.0.0",
      "dev": true,
      "license": "(MIT AND OFL-1.1)"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/1/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/2/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/2/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/@example/ui": {
      "version": "1.0.0"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/2/good/licence-list.json <<'PAIR'
{
  "own": [
    {
      "scope": "@example/",
      "reason": "These are our own packages."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/2/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/2/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/@example/ui": {
      "version": "1.0.0"
    },
    "node_modules/example-icons": {
      "version": "1.0.0",
      "license": "SEE LICENSE IN LICENSE.txt"
    },
    "node_modules/example-sounds": {
      "version": "1.0.0",
      "dev": true
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/2/bad/licence-list.json <<'PAIR'
{
  "own": [
    {
      "scope": "@example/",
      "reason": "These are our own packages."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/3/good/web/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/3/good/web/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/3/good/docs/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {},
  "devDependencies": {}
}
PAIR
cat > rulebook/pairs/supply.licences.7/3/bad/web/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/3/bad/web/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/3/bad/docs/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {}
}
PAIR
cat > rulebook/pairs/supply.licences.7/4/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/4/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/4/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/4/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/5/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/5/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/5/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^2.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/5/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/good/today.json <<'PAIR'
{
  "today": "2026-01-15"
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2026-01-14",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/6/bad/today.json <<'PAIR'
{
  "today": "2026-01-15"
}
PAIR
cat > rulebook/pairs/supply.licences.7/7/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/7/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/7/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/7/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/7/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "license": "LGPL-3.0-only"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/7/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/8/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/8/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/8/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/8/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/8/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    },
    "node_modules/example-slides": {
      "version": "1.0.0",
      "dev": true,
      "license": "GPL-3.0-only"
    },
    "node_modules/example-tape": {
      "version": "1.0.0",
      "dev": true,
      "license": "EPL-2.0"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/8/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31"
    },
    {
      "package": "example-slides",
      "licence": "GPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    },
    {
      "package": "example-tape",
      "licence": "EPL-2.0",
      "expires": "2099-02-30",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/9/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/9/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/example-parser": {
      "version": "3.0.0",
      "dev": true,
      "license": "LGPL-3.0-only"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/9/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/9/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/9/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/9/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/10/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/10/good/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/10/good/licence-list.json <<'PAIR'
{
  "allowed": [
    "MIT",
    "ISC",
    "Apache-2.0"
  ],
  "added": [
    {
      "licence": "CC-BY-4.0",
      "reason": "It is a data package, and the page names its authors."
    }
  ],
  "shipped": [
    "MIT",
    "Apache-2.0",
    "CC-BY-4.0"
  ],
  "own": [
    {
      "scope": "@example/",
      "reason": "These are our own packages."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.7/10/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "^1.0.0"
  },
  "devDependencies": {
    "example-lint": "^2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/10/bad/package-lock.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "example-app",
      "version": "1.0.0",
      "dependencies": {
        "example-router": "^1.0.0"
      },
      "devDependencies": {
        "example-lint": "^2.0.0"
      }
    },
    "node_modules/example-router": {
      "version": "1.0.0",
      "license": "MIT"
    },
    "node_modules/example-parts": {
      "version": "1.4.0",
      "license": "(MIT OR GPL-3.0-only)"
    },
    "node_modules/example-lint": {
      "version": "2.0.0",
      "dev": true,
      "license": "ISC"
    }
  }
}
PAIR
cat > rulebook/pairs/supply.licences.7/10/bad/licence-list.json <<'PAIR'
{
  "allowed": [
    "MIT",
    "ISC",
    "GPL-3.0-only"
  ],
  "added": [
    {
      "licence": "CC-BY-4.0"
    }
  ],
  "shipped": [
    "MIT",
    "BSD-3-Clause"
  ],
  "own": [
    {
      "scope": "@example",
      "reason": "These are our own packages."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/1/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/1/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/1/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/1/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/1/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/1/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/1/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT AND GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT AND GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/1/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/2/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/2/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/2/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/2/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/2/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/2/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/2/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "Unknown": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "Unknown"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/2/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/3/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/3/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/3/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/3/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/3/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/3/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/3/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/3/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/4/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/4/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

patchedDependencies:
  example-router@1.0.0:
    hash: made-up
    path: patches/example-router.patch

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/4/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "MPL-2.0": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "MPL-2.0"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/4/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/4/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/4/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

patchedDependencies:
  example-parts@1.4.0:
    hash: made-up
    path: patches/example-parts.patch

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/4/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "MPL-2.0": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "MPL-2.0"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/4/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/5/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/good/today.json <<'PAIR'
{
  "today": "2026-01-15"
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/5/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2026-01-14",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/5/bad/today.json <<'PAIR'
{
  "today": "2026-01-15"
}
PAIR
cat > rulebook/pairs/supply.licences.8/6/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/6/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/6/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/6/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/6/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/6/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0:
    dependencies:
      example-parser: 3.0.0

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/6/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/6/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/7/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/7/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/7/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/7/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/7/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0",
    "example-slides": "1.0.0",
    "example-tape": "1.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/7/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0
      example-slides:
        specifier: 1.0.0
        version: 1.0.0
      example-tape:
        specifier: 1.0.0
        version: 1.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0

  example-slides@1.0.0: {}

  example-tape@1.0.0: {}
PAIR
cat > rulebook/pairs/supply.licences.8/7/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ],
  "GPL-3.0-only": [
    {
      "name": "example-slides",
      "versions": [
        "1.0.0"
      ],
      "license": "GPL-3.0-only"
    }
  ],
  "EPL-2.0": [
    {
      "name": "example-tape",
      "versions": [
        "1.0.0"
      ],
      "license": "EPL-2.0"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/7/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31"
    },
    {
      "package": "example-slides",
      "licence": "GPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    },
    {
      "package": "example-tape",
      "licence": "EPL-2.0",
      "expires": "2099-02-30",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/8/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0",
    "example-parser": "3.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/8/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0
      example-parser:
        specifier: 3.0.0
        version: 3.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parser@3.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/8/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ],
  "LGPL-3.0-only": [
    {
      "name": "example-parser",
      "versions": [
        "3.0.0"
      ],
      "license": "LGPL-3.0-only"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/8/good/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/8/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/8/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/8/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/8/bad/licence-exceptions.json <<'PAIR'
{
  "exceptions": [
    {
      "package": "example-parser",
      "licence": "LGPL-3.0-only",
      "expires": "2099-12-31",
      "reason": "It runs in the test job alone, and nothing of it ships."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/9/good/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/9/good/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/9/good/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/9/good/licence-list.json <<'PAIR'
{
  "allowed": [
    "MIT",
    "ISC",
    "Apache-2.0"
  ],
  "added": [
    {
      "licence": "CC-BY-4.0",
      "reason": "It is a data package, and the page names its authors."
    }
  ],
  "shipped": [
    "MIT",
    "Apache-2.0",
    "CC-BY-4.0"
  ],
  "own": [
    {
      "scope": "@example/",
      "reason": "These are our own packages."
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/9/bad/package.json <<'PAIR'
{
  "name": "example-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": {
    "example-router": "1.0.0"
  },
  "devDependencies": {
    "example-lint": "2.0.0"
  }
}
PAIR
cat > rulebook/pairs/supply.licences.8/9/bad/pnpm-lock.yaml <<'PAIR'
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      example-router:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      example-lint:
        specifier: 2.0.0
        version: 2.0.0

snapshots:

  example-lint@2.0.0: {}

  example-parts@1.4.0: {}

  example-router@1.0.0:
    dependencies:
      example-parts: 1.4.0
PAIR
cat > rulebook/pairs/supply.licences.8/9/bad/pnpm-licences.json <<'PAIR'
{
  "MIT": [
    {
      "name": "example-router",
      "versions": [
        "1.0.0"
      ],
      "license": "MIT"
    }
  ],
  "(MIT OR GPL-3.0-only)": [
    {
      "name": "example-parts",
      "versions": [
        "1.4.0"
      ],
      "license": "(MIT OR GPL-3.0-only)"
    }
  ],
  "ISC": [
    {
      "name": "example-lint",
      "versions": [
        "2.0.0"
      ],
      "license": "ISC"
    }
  ]
}
PAIR
cat > rulebook/pairs/supply.licences.8/9/bad/licence-list.json <<'PAIR'
{
  "allowed": [
    "MIT",
    "ISC",
    "GPL-3.0-only"
  ],
  "added": [
    {
      "licence": "CC-BY-4.0"
    }
  ],
  "shipped": [
    "MIT",
    "BSD-3-Clause"
  ],
  "own": [
    {
      "scope": "@example",
      "reason": "These are our own packages."
    }
  ]
}
PAIR
sha256sum -c - <<'SUMS'
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/1/good/package.json
f43e2f74ed5fe3e48d4190fb892663353e6971d78fd047b80f41cc5b66b4f342  rulebook/pairs/supply.licences.7/1/good/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/1/good/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/1/bad/package.json
1d0cde4f59e2e8f75ae9a61fa6e86bf60f227c5551179de8c58204063ac85780  rulebook/pairs/supply.licences.7/1/bad/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/1/bad/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/2/good/package.json
1cdc49a498e7e9b086b017c6b5fbe68441f3ed4e8975844f5c88b125cec34057  rulebook/pairs/supply.licences.7/2/good/package-lock.json
744578aca038b25d0250115a32ebaffddf7e5afebbbfe60c7e6bcc783bf0e64a  rulebook/pairs/supply.licences.7/2/good/licence-list.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/2/bad/package.json
9d6bf3fcca2de006bb4312c0f6213f605ffab1fc1482f4da6116a7abfbc4827e  rulebook/pairs/supply.licences.7/2/bad/package-lock.json
744578aca038b25d0250115a32ebaffddf7e5afebbbfe60c7e6bcc783bf0e64a  rulebook/pairs/supply.licences.7/2/bad/licence-list.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/3/good/web/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/3/good/web/package-lock.json
047b96d57a5ca3c1a3de2c2dc2f6b1e4194474e870329d97fe257386a842217b  rulebook/pairs/supply.licences.7/3/good/docs/package.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/3/bad/web/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/3/bad/web/package-lock.json
bb3081c8e68ae9edd68adb537afeb8476b112310613d73160d72d17b2c55c591  rulebook/pairs/supply.licences.7/3/bad/docs/package.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/4/good/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/4/good/package-lock.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/4/bad/package.json
8bd8050c349647c7db3e5c4e21c3b200d71301b308b87a95c41a1e91ad29a147  rulebook/pairs/supply.licences.7/4/bad/package-lock.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/5/good/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/5/good/package-lock.json
918398e1afaef736ba58a404870296ae270eb75d1c50cceca02fe29e4d12eb18  rulebook/pairs/supply.licences.7/5/bad/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/5/bad/package-lock.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/6/good/package.json
f43e2f74ed5fe3e48d4190fb892663353e6971d78fd047b80f41cc5b66b4f342  rulebook/pairs/supply.licences.7/6/good/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/6/good/licence-exceptions.json
033be0939fb8231adc774bce9823f97b1bda211ea0daa831a4bb4ead26dcb148  rulebook/pairs/supply.licences.7/6/good/today.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/6/bad/package.json
f43e2f74ed5fe3e48d4190fb892663353e6971d78fd047b80f41cc5b66b4f342  rulebook/pairs/supply.licences.7/6/bad/package-lock.json
cd58118b63f9f5e6e5790cd01d265c14ac137a4d4c2574a66f70a2d6d6410eb8  rulebook/pairs/supply.licences.7/6/bad/licence-exceptions.json
033be0939fb8231adc774bce9823f97b1bda211ea0daa831a4bb4ead26dcb148  rulebook/pairs/supply.licences.7/6/bad/today.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/7/good/package.json
f43e2f74ed5fe3e48d4190fb892663353e6971d78fd047b80f41cc5b66b4f342  rulebook/pairs/supply.licences.7/7/good/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/7/good/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/7/bad/package.json
6eeb46458477fc663150712ee0ecf32a384f45fc8b41e022329783b618ca60f8  rulebook/pairs/supply.licences.7/7/bad/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/7/bad/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/8/good/package.json
f43e2f74ed5fe3e48d4190fb892663353e6971d78fd047b80f41cc5b66b4f342  rulebook/pairs/supply.licences.7/8/good/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/8/good/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/8/bad/package.json
48b899e963699e260a21f5b4dcdc108483636d4c55e5abfe07a197126a4a231d  rulebook/pairs/supply.licences.7/8/bad/package-lock.json
d9b89133b42512da6c03f395083a13d7400a1cb64697f57cecb9adbcc49c85ad  rulebook/pairs/supply.licences.7/8/bad/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/9/good/package.json
f43e2f74ed5fe3e48d4190fb892663353e6971d78fd047b80f41cc5b66b4f342  rulebook/pairs/supply.licences.7/9/good/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/9/good/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/9/bad/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/9/bad/package-lock.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.7/9/bad/licence-exceptions.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/10/good/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/10/good/package-lock.json
ddae4edccc22c68327d1dedd9ac758c0d386d1baa505ac5381b2f6b25e2c1d33  rulebook/pairs/supply.licences.7/10/good/licence-list.json
23b89133e3cfa1c49f0acf63455cc64a2631ffcbb402f63af62de8860e362241  rulebook/pairs/supply.licences.7/10/bad/package.json
b93eabc06d62326a319b8260476217eded87dbcde2f1444e3975ccad46bdd51b  rulebook/pairs/supply.licences.7/10/bad/package-lock.json
e8d608ecae94a911944203eca816fb37d6ebb8fd5be5652b05fda32986639b5e  rulebook/pairs/supply.licences.7/10/bad/licence-list.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/1/good/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/1/good/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/1/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/1/good/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/1/bad/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/1/bad/pnpm-lock.yaml
20b87234bfcbaf61367e45635517ccad0615c6542dabe407d11e47a05b1ef1e3  rulebook/pairs/supply.licences.8/1/bad/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/1/bad/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/2/good/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/2/good/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/2/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/2/good/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/2/bad/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/2/bad/pnpm-lock.yaml
5aaf19087d597c8364a62d1ef20b41c5ae1faad076d9038c2d647b12c889c699  rulebook/pairs/supply.licences.8/2/bad/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/2/bad/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/3/good/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/3/good/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/3/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/3/good/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/3/bad/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/3/bad/pnpm-lock.yaml
f2190c9fd29365aa8857617bc1a055978e6df9f8790aac79732696253921ee0c  rulebook/pairs/supply.licences.8/3/bad/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/3/bad/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/4/good/package.json
d2f27598d2866ecfdf56d80f29d405139d80ef3f8485d6c622ddc6afcfa48b23  rulebook/pairs/supply.licences.8/4/good/pnpm-lock.yaml
c48ee52c07f8f7ba959ab6e8f34d0385add2990f008fdb5ff3b2f38b5d3fd87f  rulebook/pairs/supply.licences.8/4/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/4/good/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/4/bad/package.json
54db113e3e012cbcd728ba105c8d9baedcc9867f888cedab1a5c832573d7935e  rulebook/pairs/supply.licences.8/4/bad/pnpm-lock.yaml
c48ee52c07f8f7ba959ab6e8f34d0385add2990f008fdb5ff3b2f38b5d3fd87f  rulebook/pairs/supply.licences.8/4/bad/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/4/bad/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/5/good/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/5/good/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/5/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/5/good/licence-exceptions.json
033be0939fb8231adc774bce9823f97b1bda211ea0daa831a4bb4ead26dcb148  rulebook/pairs/supply.licences.8/5/good/today.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/5/bad/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/5/bad/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/5/bad/pnpm-licences.json
cd58118b63f9f5e6e5790cd01d265c14ac137a4d4c2574a66f70a2d6d6410eb8  rulebook/pairs/supply.licences.8/5/bad/licence-exceptions.json
033be0939fb8231adc774bce9823f97b1bda211ea0daa831a4bb4ead26dcb148  rulebook/pairs/supply.licences.8/5/bad/today.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/6/good/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/6/good/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/6/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/6/good/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/6/bad/package.json
d39e30a0fecde0e3b8668d2addbe630a687e1df6cfa1efb4ccd1731abfc5f6ce  rulebook/pairs/supply.licences.8/6/bad/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/6/bad/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/6/bad/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/7/good/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/7/good/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/7/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/7/good/licence-exceptions.json
3d3b9eb581db880ca1be4082c3f907f76e516b05427908662788574b208b4039  rulebook/pairs/supply.licences.8/7/bad/package.json
fc20706bcb1eddaff615e321a15a329e99f4c81f948705373bcf9a6d9b1fc19e  rulebook/pairs/supply.licences.8/7/bad/pnpm-lock.yaml
68f6e3ea983e9fe76eb698825068874cce4da7c6823ce983eb01fcd7c11408d6  rulebook/pairs/supply.licences.8/7/bad/pnpm-licences.json
d9b89133b42512da6c03f395083a13d7400a1cb64697f57cecb9adbcc49c85ad  rulebook/pairs/supply.licences.8/7/bad/licence-exceptions.json
da394594735421a6893c46e322ffa2c70b8324d76ffac2aeea9f42d74cffab8f  rulebook/pairs/supply.licences.8/8/good/package.json
0a9f685ff8553f041a66917fb1da15fc807b2ef325b0ac06b7f2918b65bc63ce  rulebook/pairs/supply.licences.8/8/good/pnpm-lock.yaml
a123a2def62e7c06948035b96da753607690bea0a5ac9923644885cbd4d61088  rulebook/pairs/supply.licences.8/8/good/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/8/good/licence-exceptions.json
c7303875e7a8ac61ccb166dcfa143073141c6d7bc976c37ac68369ee4e47dd53  rulebook/pairs/supply.licences.8/8/bad/package.json
0a9b494ac60339d1b8d83a26c2060514e23b7de4828ae1dafb4e8094f54387af  rulebook/pairs/supply.licences.8/8/bad/pnpm-lock.yaml
b5c4f9a60cc67d61d37adee38d6c6f3f4ed9460ea29436a3d3798393591da637  rulebook/pairs/supply.licences.8/8/bad/pnpm-licences.json
21335e32da63e9838e145cdc5ecfc0163ec5470d046c19032e52bd67da3fa618  rulebook/pairs/supply.licences.8/8/bad/licence-exceptions.json
c7303875e7a8ac61ccb166dcfa143073141c6d7bc976c37ac68369ee4e47dd53  rulebook/pairs/supply.licences.8/9/good/package.json
0a9b494ac60339d1b8d83a26c2060514e23b7de4828ae1dafb4e8094f54387af  rulebook/pairs/supply.licences.8/9/good/pnpm-lock.yaml
b5c4f9a60cc67d61d37adee38d6c6f3f4ed9460ea29436a3d3798393591da637  rulebook/pairs/supply.licences.8/9/good/pnpm-licences.json
ddae4edccc22c68327d1dedd9ac758c0d386d1baa505ac5381b2f6b25e2c1d33  rulebook/pairs/supply.licences.8/9/good/licence-list.json
c7303875e7a8ac61ccb166dcfa143073141c6d7bc976c37ac68369ee4e47dd53  rulebook/pairs/supply.licences.8/9/bad/package.json
0a9b494ac60339d1b8d83a26c2060514e23b7de4828ae1dafb4e8094f54387af  rulebook/pairs/supply.licences.8/9/bad/pnpm-lock.yaml
b5c4f9a60cc67d61d37adee38d6c6f3f4ed9460ea29436a3d3798393591da637  rulebook/pairs/supply.licences.8/9/bad/pnpm-licences.json
e8d608ecae94a911944203eca816fb37d6ebb8fd5be5652b05fda32986639b5e  rulebook/pairs/supply.licences.8/9/bad/licence-list.json
SUMS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
for id in supply.licences.7 supply.licences.8; do
  grep -F "\"id\":\"$id\"" rulebook/base/supply/rules/licences.jsonl | grep -qF '"status":"proposed"' || { echo "$id is not proposed: run add first." >&2; exit 1; }
done
if grep -qE '"decision_id":"decide-trial-supply-licences-[78]"' rulebook/decisions.jsonl; then echo 'A decision is already written.' >&2; exit 1; fi
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["supply.licences.7"],"cited_sources":["npm-package-lock","spdx-licence-expressions"],"decided_on":"2027-01-02","decision_id":"decide-trial-supply-licences-7","position":null,"rejected":["More bindings on supply.licences.1 to .3: those rules are in force everywhere, and this binds only a project that says it uses the package manager.","Taking the rulebook's own runner off those three now: it stays until these pairs have been proved and used."],"text":"Ten Conftest policies judge the licences of npm packages in a project that declares the mark npm-licences: the list, the SPDX form, what is declared and missing, and the dated exceptions. Each has a pair, which the hosted run has proved.","title":"supply.licences.7 enters trial","who":"hand edit"}
{"cited_bindings":[],"cited_rules":["supply.licences.8"],"cited_sources":["pnpm-licenses","spdx-licence-expressions"],"decided_on":"2027-01-02","decision_id":"decide-trial-supply-licences-8","position":null,"rejected":["More bindings on supply.licences.1 to .3: those rules are in force everywhere, and this binds only a project that says it uses the package manager.","Taking the rulebook's own runner off those three now: it stays until these pairs have been proved and used."],"text":"Nine Conftest policies judge the licences of pnpm packages in a project that declares the mark pnpm-licences: the list, the SPDX form, what is declared and missing, and the dated exceptions. Each has a pair, which the hosted run has proved.","title":"supply.licences.8 enters trial","who":"hand edit"}
ROW
gragas rule promote supply.licences.7 --decision decide-trial-supply-licences-7 --apply
gragas rule promote supply.licences.8 --decision decide-trial-supply-licences-8 --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
