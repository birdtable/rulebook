// Reads a project's SQL files at the place each entry's option `files` names. It reads no disk, runs no git and
// starts no program: the runner hands it the files, and the base's as `before`.
//
// An expand migration says when the old column or table goes and who reads it, and past that date a later
// migration has dropped it:
//   -- contract-by: 2027-01-31 column orders.legacy_total
//   -- contract-by: 2027-01-31 table orders_old
//   -- readers: the api of the release before this one
// Migrations are read in the order of their file names, numbers as numbers.

import { taken } from "./places.mjs";
import { NotJudged, openInput } from "./input.mjs";

const token =
	/(--[^\n]*)|(\/\*[\s\S]*?(?:\*\/|$))|([Ee]'(?:\\[\s\S]|''|[^'\\])*(?:'|$)|'(?:[^']|'')*(?:'|$))|(\$([A-Za-z_]\w*)?\$[\s\S]*?(?:\$\5\$|$))|("(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\])|([A-Za-z_]\w*)|(\s+)|([\s\S])/g;

// scan answers a text's statements, each a list of words and marks, and its
// comments. A string is the word '', so SQL quoted in one is not read; its text is kept
// apart, for SQLite's names in single quotes.
function scan(text) {
	const statements = [];
	const comments = [];
	let words = [];
	let line = 1;
	const end = () => {
		if (words.length > 0) {
			statements.push(words);
		}
		words = [];
	};
	for (const [all, comment, block, string, dollar, , quoted, word, space, mark] of text.matchAll(token)) {
		if (comment !== undefined) {
			comments.push({ text: comment.slice(2).trim(), line });
		} else if (block !== undefined) {
			comments.push({ text: block.slice(2).replace(/\*\/$/, "").replace(/^[\s*]+/, "").trim(), line, block: true });
		} else if (string !== undefined) {
			words.push({ text: "''", line, string: string.slice(string.indexOf("'") + 1, -1) });
		} else if (dollar !== undefined) {
			words.push({ text: "''", line });
		} else if (quoted !== undefined) {
			words.push({ text: quoted.slice(1, -1), line, quoted: true });
		} else if (word !== undefined) {
			words.push({ text: word.toLowerCase(), line });
		} else if (mark === ";") {
			end();
		} else if (space === undefined && mark !== undefined) {
			words.push({ text: mark, line });
		}
		line += all.split("\n").length - 1;
	}
	end();
	return { statements, comments };
}

const is = (word, text) => word !== undefined && !word.quoted && word.text === text;

// reader steps through one statement.
function reader(words) {
	let at = 0;
	return {
		peek: () => words[at],
		take(...texts) {
			if (texts.every((text, i) => is(words[at + i], text))) {
				at += texts.length;
				return true;
			}
			return false;
		},
		// name reads a table's name, without the schema public or main.
		name() {
			const parts = [];
			do {
				if (words[at] === undefined) {
					break;
				}
				const word = words[at++];
				parts.push(word.string ?? word.text);
			} while (this.take("."));
			if (parts.length > 1 && (parts[0] === "public" || parts[0] === "main")) {
				parts.shift();
			}
			return parts.join(".");
		},
		skip: () => words[at++],
	};
}

// dropped answers what a statement removes, as "table t" and "column t.c".
function dropped(words) {
	const read = reader(words);
	const found = [];
	if (read.take("drop", "table")) {
		read.take("if", "exists");
		do {
			found.push(`table ${read.name()}`);
		} while (read.take(","));
	} else if (read.take("alter", "table")) {
		read.take("if", "exists");
		read.take("only");
		const table = read.name();
		let depth = 0;
		let starts = true;
		while (read.peek() !== undefined) {
			if (starts && depth === 0 && read.take("drop")) {
				const column = read.take("column");
				read.take("if", "exists");
				if (column || !["constraint", "default", "not", "identity", "expression"].some((w) => is(read.peek(), w))) {
					found.push(`column ${table}.${read.name()}`);
				}
				starts = false;
				continue;
			}
			const word = read.skip();
			depth += is(word, "(") ? 1 : is(word, ")") ? -1 : 0;
			starts = depth === 0 && is(word, ",");
		}
	}
	return found;
}

// virtual answers the name of the virtual table a statement makes, or nothing.
function virtual(words) {
	const read = reader(words);
	if (!read.take("create", "virtual", "table")) {
		return undefined;
	}
	read.take("if", "not", "exists");
	return read.name().toLowerCase();
}

// loose answers the table a CREATE TABLE makes without STRICT, or nothing.
function loose(words) {
	const read = reader(words);
	if (!read.take("create")) {
		return undefined;
	}
	if (!read.take("temp")) {
		read.take("temporary");
	}
	if (!read.take("table")) {
		return undefined;
	}
	read.take("if", "not", "exists");
	const name = read.name();
	// SQLite's own tables stand in a dumped schema and take no STRICT.
	if (/(^|\.)sqlite_/i.test(name)) {
		return undefined;
	}
	const close = words.findLastIndex((word) => is(word, ")"));
	const strict = close >= 0 && words.slice(close + 1).some((word) => is(word, "strict"));
	return strict ? undefined : { name, line: words[0].line };
}

const day = (text) => {
	const at = new Date(`${text}T00:00:00Z`);
	return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(text);
};

const target = (kind, name) => {
	const parts = name.toLowerCase().split(".");
	if (parts.length > 1 && (parts[0] === "public" || parts[0] === "main") && parts.length > (kind === "column" ? 2 : 1)) {
		parts.shift();
	}
	return `${kind} ${parts.join(".")}`;
};

const base = (path) => path.slice(path.lastIndexOf("/") + 1);
const folder = (path) => path.slice(0, path.lastIndexOf("/") + 1);
const isDown = (path) => /\.down\.sql$/i.test(path);

// leftovers checks migrations, given as { path, text }, against today.
function leftovers(files, today) {
	// Nobody runs a down file going forward, so it is no part of the order.
	const order = files.filter((file) => !isDown(file.path)).sort((a, b) => base(a.path).localeCompare(base(b.path), "en", { numeric: true }));
	const read = order.map((file) => ({ path: file.path, ...scan(file.text) }));
	const found = [];
	read.forEach((file, i) => {
		const marks = file.comments.filter((c) => (c.block ? /^[\s*]*contract-by\b/im : /^contract-by\b/i).test(c.text));
		if (marks.length === 0) {
			return;
		}
		const at = (line, message) => found.push({ path: file.path, line, message });
		if (!file.comments.some((comment) => !comment.block && /^readers:\s*\S/i.test(comment.text))) {
			at(marks[0].line, 'it has contract-by and no "readers:" line naming who is alive during the deploy');
		}
		// A table's or column's name is matched in any case, as the header's is.
		// Each folder is a set of migrations of its own.
		const after = read.slice(i + 1).filter((next) => folder(next.path) === folder(file.path));
		const later = new Set(after.flatMap((next) => next.statements.flatMap(dropped).map((what) => what.toLowerCase())));
		for (const mark of marks) {
			if (mark.block) {
				at(mark.line, 'write contract-by in a "--" comment, one line for each column or table');
				continue;
			}
			const parts = /^contract-by:\s*(\d{4}-\d{2}-\d{2})\s+(column|table)\s+([\w.]+)$/i.exec(mark.text);
			if (parts === null || !day(parts[1]) || (parts[2].toLowerCase() === "column" && !parts[3].includes("."))) {
				at(mark.line, 'write "contract-by: YYYY-MM-DD column <table>.<column>" or "... table <name>"');
				continue;
			}
			const [, date, kind, name] = parts;
			const what = target(kind.toLowerCase(), name);
			const table = `table ${what.slice(what.indexOf(" ") + 1, what.lastIndexOf("."))}`;
			const gone = later.has(what) || (kind.toLowerCase() === "column" && later.has(table));
			if (date < today && !gone) {
				at(mark.line, `${what} was to be gone by ${date}, and no later migration drops it`);
			}
		}
	});
	return found;
}

// loosened checks schema files, given as { path, text }.
function loosened(files) {
	return files.flatMap(({ path, text }) => {
		const { statements } = scan(text);
		// SQLite makes a virtual table's shadow tables itself, and they take no STRICT.
		const shadows = statements.map(virtual).filter((name) => name !== undefined).map((name) => `${name}_`);
		return statements
			.map(loose)
			.filter((table) => table !== undefined && !shadows.some((start) => table.name.toLowerCase().startsWith(start)))
			.map((table) => ({ path, line: table.line, message: `table ${table.name} is not STRICT` }));
	});
}

// unkeyed answers the lines of the REFERENCES that say nothing about ON DELETE, in
// a CREATE TABLE or an ALTER TABLE.
function unkeyed(words) {
	if (!(is(words[0], "create") || is(words[0], "alter")) || !words.slice(1, 4).some((word) => is(word, "table"))) {
		return [];
	}
	const found = [];
	words.forEach((word, at) => {
		if (!is(word, "references")) {
			return;
		}
		let depth = 0;
		for (let i = at + 1; i < words.length; i++) {
			depth += is(words[i], "(") ? 1 : is(words[i], ")") ? -1 : 0;
			if (depth < 0 || (depth === 0 && (is(words[i], ",") || is(words[i], "references")))) {
				break;
			}
			if (depth === 0 && is(words[i], "on") && is(words[i + 1], "delete")) {
				return;
			}
		}
		found.push(word.line);
	});
	return found;
}

// landed: the base's migrations stay as they are.
function landed(before, after) {
	const found = [];
	for (const [path, text] of before) {
		// Flyway runs an R__ file again whenever it changes, and a down migration may go.
		if (/^R__/.test(base(path)) || (/\.down\.sql$/i.test(path) && !after.has(path))) {
			continue;
		}
		if (after.get(path) !== text) {
			const what = after.has(path) ? "changed" : "gone";
			found.push({ path, line: 1, message: `a migration of the base is ${what}; write a new one` });
		}
	}
	return found;
}

// numbers: no new migration has the number another of its folder has.
function numbers(before, after) {
	const found = [];
	const seen = new Map();
	// The base's come first: two landed ones with one number can't be put right any more.
	const paths = [...after.keys()].sort((a, b) => Number(before.has(b)) - Number(before.has(a)));
	for (const path of paths) {
		// 2024-01-31-orders.sql and 1.1__orders.sql begin with a date or a version, not a number.
		const number = /^\d+(?!\d|[-.]\d)/.exec(base(path));
		if (number === null) {
			continue;
		}
		// An up file and its down file are one migration.
		const stem = base(path).replace(/(\.(up|down))?\.sql$/i, "");
		const key = `${path.slice(0, path.lastIndexOf("/") + 1)}${BigInt(number[0])}`;
		const first = seen.get(key) ?? stem;
		seen.set(key, first);
		if (first !== stem && !before.has(path)) {
			found.push({ path, line: 1, message: `its number is that of ${first}` });
		}
	}
	return found;
}

const added = (before, after) => [...after].filter(([path]) => !before.has(path));

const onDelete = (before, after) =>
	added(before, after)
		.filter(([path]) => !/\.down\.sql$/i.test(path))
		.flatMap(([path, text]) =>
			scan(text)
				.statements.flatMap(unkeyed)
				.map((line) => ({ path, line, message: "REFERENCES says nothing about ON DELETE" })),
		);

const down = (before, after) =>
	added(before, after)
		.filter(([path]) => /\.down\.sql$/i.test(path))
		.map(([path]) => ({ path, line: 1, message: "no down migration; a later migration puts a mistake right" }));

// destroys answers what of a statement cannot be got back: what it drops, empties, or retypes.
function destroys(words) {
	const found = dropped(words);
	const read = reader(words);
	if (read.take("drop", "schema") || read.take("drop", "database")) {
		read.take("if", "exists");
		found.push(`${words[1].text} ${read.name()}`);
	} else if (read.take("truncate")) {
		read.take("table");
		read.take("only");
		found.push(`the rows of ${read.name()}`);
	} else if (read.take("alter", "table")) {
		read.take("if", "exists");
		read.take("only");
		const table = read.name();
		let depth = 0;
		let starts = true;
		while (read.peek() !== undefined) {
			// MySQL's two forms give a column a new type, each at the start of a part.
			if (starts && depth === 0 && (read.take("modify") || read.take("change"))) {
				read.take("column");
				read.take("if", "exists");
				read.take("(");
				found.push(`the type of ${table}.${read.name()}`);
				starts = false;
				continue;
			}
			if (!read.take("alter")) {
				const word = read.skip();
				depth += is(word, "(") ? 1 : is(word, ")") ? -1 : 0;
				starts = depth === 0 && is(word, ",");
				continue;
			}
			starts = false;
			read.take("column");
			const column = read.name();
			// Whether a new type keeps every value can't be told from the statement.
			if (read.take("type") || read.take("set", "data", "type")) {
				found.push(`the type of ${table}.${column}`);
			}
		}
	}
	return found;
}

// planned: a new migration that destroys comes with a plan, written or changed in the same change, that names it.
const planned = (before, after, today, plans) =>
	added(before, after)
		.filter(([path]) => !isDown(path))
		.filter(([path]) => !plans.some((plan) => plan.includes(base(path))))
		.flatMap(([path, text]) =>
			scan(text).statements.flatMap((words) =>
				destroys(words).map((what) => ({ path, line: words[0].line, message: `it destroys ${what}, and no plan of this change names ${base(path)}` })),
			),
		);

// appendOnly: each table the list names is made with a trigger before UPDATE and one before DELETE.
function appendOnly(files, names) {
	const made = new Map();
	const refused = new Map();
	for (const { path, text } of files) {
		for (const words of scan(text).statements) {
			const read = reader(words);
			if (!read.take("create")) continue;
			read.take("or", "replace");
			if (read.take("table")) {
				read.take("if", "not", "exists");
				made.set(read.name().toLowerCase(), { path, line: words[0].line });
				continue;
			}
			read.take("constraint");
			if (!read.take("trigger")) continue;
			read.take("if", "not", "exists");
			read.name();
			if (!read.take("before")) continue;
			const events = [];
			while (read.peek() !== undefined && !read.take("on")) events.push(read.skip().text.toLowerCase());
			// UPDATE OF names columns, so an update of any other column passes.
			const whole = events.filter((event, i) => !(event === "update" && events[i + 1]?.toLowerCase() === "of"));
			const table = read.name().toLowerCase();
			refused.set(table, new Set([...(refused.get(table) ?? []), ...whole]));
		}
	}
	return names.flatMap((name) => {
		const table = name.toLowerCase().replace(/^(public|main)\./, "");
		if (!made.has(table)) throw new NotJudged(`no .sql file makes the append-only table ${name}`);
		const missing = ["update", "delete"].filter((event) => !refused.get(table)?.has(event));
		return missing.length ? [{ ...made.get(table), message: `the table ${name} records facts and has no trigger before ${missing.join(" or ")}` }] : [];
	});
}

// keptSchemas: no statement names a table of a schema another owns.
function keptSchemas(files, names) {
	const kept = new Set(names.map((name) => name.toLowerCase()));
	return files.flatMap(({ path, text }) =>
		scan(text).statements.flatMap((words) =>
			words
				.filter((word, i) => kept.has(word.text.toLowerCase()) && is(words[i + 1], "."))
				.map((word) => ({ path, line: word.line, message: `it names a table of the schema ${word.text}, which another owns` })),
		),
	);
}

// extensions: no extension, foreign data wrapper or dblink.
const extensions = (files) =>
	files.flatMap(({ path, text }) =>
		scan(text).statements.flatMap((words) => {
			const read = reader(words);
			const what = read.take("create", "extension")
				? "an extension"
				: read.take("create", "foreign", "data", "wrapper") || read.take("create", "server")
					? "a foreign data wrapper or server"
					: words.some((word, i) => /^dblink(_(exec|connect|connect_u|open|fetch|send_query))?$/i.test(word.text) && is(words[i + 1], "("))
						? "a dblink call"
						: undefined;
			return what ? [{ path, line: words[0].line, message: `it makes or uses ${what}` }] : [];
		}),
	);

const list = (files) => [...files].map(([path, text]) => ({ path, text }));

export const ENTRIES = {
	migrations: { run: (before, after, today) => leftovers(list(after), today) },
	schema: { run: (before, after) => loosened(list(after)) },
	landed: { based: true, run: landed },
	numbers: { based: true, run: numbers },
	"on-delete": { based: true, run: onDelete },
	down: { based: true, run: down },
	planned: { based: true, plans: true, run: planned },
	"append-only": { names: "appendOnly", run: (before, after, today, plans, names) => appendOnly(list(after), names) },
	"kept-schemas": { names: "keptSchemas", run: (before, after, today, plans, names) => keptSchemas(list(after), names) },
	extensions: { run: (before, after) => extensions(list(after)) },
};

// sqlFiles is the .sql files that are a named place or lie below it, path -> text, in the order of their paths.
function sqlFiles(files, places) {
	const paths = Object.keys(files)
		.filter((path) => path.toLowerCase().endsWith(".sql"))
		.filter(taken(places))
		.sort();
	return new Map(paths.map((path) => [path, files[path]]));
}

/**
 * check({ entries, files, before }) gives { findings: [{ entry, path, line, message }],
 * notJudged: [{ entry, reason }] }. An entry's place is its option `files`: one path or a list of them.
 * The entry planned has a second place, plans; append-only and kept-schemas have a list of
 * names, one a line, at the place appendOnly or keptSchemas.
 * before is undefined where there is no merge base; a path it lacks is a new file. The option
 * today, a YYYY-MM-DD the runner fills, is the day of the run.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	const notes = [];
	for (const { entry, options, places, basePlaces } of input.entries ?? []) {
		const skip = (reason) => notJudged.push({ entry, reason });
		if (!Object.hasOwn(ENTRIES, entry)) {
			skip("this checker has no such entry");
			continue;
		}
		const { based, plans, names, run } = ENTRIES[entry];
		const named = [places?.files ?? []].flat();
		if (named.length === 0 || !named.every((place) => typeof place === "string" && place !== "")) {
			skip("the place files is not filled");
			continue;
		}
		const planPlaces = [places?.plans ?? []].flat();
		if (plans && (planPlaces.length === 0 || !planPlaces.every((place) => typeof place === "string" && place !== ""))) {
			skip("the place plans is not filled");
			continue;
		}
		const listFile = names ? places?.[names] : undefined;
		if (names && (typeof listFile !== "string" || !input.hasText(listFile))) {
			skip(`the place ${names} is not filled with a file that is there`);
			continue;
		}
		if (based && input.before === undefined) {
			skip("there is no merge base to compare with");
			continue;
		}
		if (entry === "migrations" && !/^\d{4}-\d{2}-\d{2}$/.test(options?.today ?? "")) {
			skip("today is not a date");
			continue;
		}
		try {
		const after = sqlFiles(input.files, named);
		const before = based ? sqlFiles(input.before, named) : new Map();
		// landed alone judges files that are all gone.
		if (after.size === 0 && (before.size === 0 || entry !== "landed")) {
			skip(`no .sql file at ${named.join(", ")}`);
			continue;
		}
		// A place that was renamed or mistyped is named, though another holds files.
		for (const place of named) {
			if (after.size > 0 && ![...after.keys()].some(taken([place]))) skip(`no .sql file at ${place}`);
		}
		// Places that moved would leave the base's files compared with nothing.
		const gone = [basePlaces?.files ?? []].flat().filter((place) => !named.includes(place));
		if (based && basePlaces === null) skip("the settings at the merge base can't be read");
		else if (based && gone.length) skip(`the settings at the merge base name ${gone.join(" and ")} for files, which they name no more`);
		else if (based && before.size === 0 && after.size > 0 && !Object.keys(input.before).some((path) => path.toLowerCase().endsWith(".sql") && !Object.hasOwn(input.files, path))) {
			notes.push({ entry, message: `no .sql file at ${named.join(", ")} at the merge base: nothing to compare with` });
		}
		// Files moved to a new place have nothing there in the base to be held to.
		if (entry === "landed" && before.size === 0) {
			const moved = Object.keys(input.before).find((path) => path.toLowerCase().endsWith(".sql") && !Object.hasOwn(input.files, path));
			if (moved) skip(`${moved} of the base is gone, and the base holds no .sql file at ${named.join(", ")}`);
		}
		// The text of each plan this change writes or changes.
		const written = plans
			? Object.keys(input.files)
					.filter(taken(planPlaces))
					// A picture or a link among the plans has no text and is no plan.
					.filter((path) => input.hasText(path) && !(input.base.hasText(path) && input.base.files[path] === input.files[path]))
					.map((path) => input.files[path])
			: [];
		const listed = names ? input.files[listFile].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : [];
		if (names && listed.length === 0) {
			skip(`${listFile} names nothing`);
			continue;
		}
		findings.push(...run(before, after, options?.today, written, listed).map((found) => ({ entry, ...found })));
		} catch (e) {
			// One entry's error does not take the others' answers with it.
			skip(e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}`);
		}
	}
	return { findings, notJudged, ...(notes.length ? { notes } : {}) };
}
