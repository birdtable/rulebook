// The rulebook's checks of a project's declared layers and modules against its paths and imports.
// check(input) reads nothing but input: the runner reads the files and fills `before` and each entry's `made`.
import { NotJudged, openInput, renamed } from "./input.mjs";
import { unmatched } from "./modules.mjs";
import { exactlyOne } from "./exactly-one.mjs";
import { family } from "./family.mjs";
import { enforced } from "./enforced.mjs";
import { composition } from "./composition.mjs";
import { domains } from "./domains.mjs";
import { moduleGraph } from "./graph.mjs";
import { newWays } from "./new-ways.mjs";
import { corePure, oneAdapter, publicEntry, storeSeam } from "./imported.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
export const DEFAULTS = {
	skipped: ["generated", "node_modules", "testdata", "vendor"],
	sources: [".astro", ".cjs", ".cts", ".go", ".js", ".jsx", ".mjs", ".mts", ".svelte", ".ts", ".tsx", ".vue"],
	portsFolder: "ports",
	"graph-binds-from": 6,
	"core-layer": "core",
	"entry-layer": "entry",
	tests: ["**/*_test.go", "**/*.test.*", "**/*.spec.*", "**/test/**", "**/tests/**"],
	// The packages of the two standard libraries that reach outside the program, each by its whole name.
	impure: [
		"child_process", "cluster", "dgram", "dns", "dns/promises", "fs", "fs/promises", "http", "http2", "https", "inspector", "inspector/promises", "net", "os", "process", "readline", "readline/promises", "repl", "sqlite", "tls", "tty", "worker_threads",
		"crypto/tls", "database/sql", "io/ioutil", "log/syslog", "net/http", "net/http/cgi", "net/http/fcgi", "net/http/httputil", "net/rpc", "net/rpc/jsonrpc", "net/smtp", "net/textproto", "os/exec", "os/signal", "os/user", "plugin", "syscall",
	],
	"storage-clients": [
		"pg", "kysely", "mysql2", "mongodb", "redis", "ioredis", "better-sqlite3", "sqlite", "@aws-sdk/client-dynamodb", "@aws-sdk/lib-dynamodb", "@aws-sdk/client-s3",
		"database/sql", "github.com/jackc/pgx", "github.com/lib/pq", "github.com/go-sql-driver/mysql", "github.com/mattn/go-sqlite3", "modernc.org/sqlite",
		"go.mongodb.org/mongo-driver", "github.com/redis/go-redis", "github.com/aws/aws-sdk-go-v2/service/dynamodb", "github.com/aws/aws-sdk-go-v2/service/s3",
	],
};

export const ENTRIES = {
	"arch-layers-3": exactlyOne,
	"arch-layers-14": family,
	"arch-layers-2": enforced,
	"arch-ports-13": composition,
	"arch-ports-8": domains,
	"arch-ports-15": newWays,
	"arch-ports-1": corePure,
	"arch-ports-6": oneAdapter,
	"arch-layers-5": publicEntry,
	"arch-layers-8": moduleGraph,
	"store-seams-1": storeSeam,
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// The places and options that hold path patterns: tables of them, or lists of them.
const PATTERNS = ["layers", "library-adapters", "domain-modules", "port-files", "module-manifests", "manifests", "app-shell"];

// Whether every path of the pattern is one of the old pattern. Only what is plain is told: the same text, or
// anything under a folder the old one took whole.
const within = (pattern, old) => pattern === old || old === "**" || (old.endsWith("/**") && pattern.startsWith(old.slice(0, -2)));

function context(input, options, places, made, found, unjudged, notes, entry, had) {
	// A place the program has not filled leaves the entry unjudged.
	const written = { ...options, ...places };
	const read = new Set();
	const set = new Proxy({ ...DEFAULTS, ...written }, {
		get(all, key) {
			if (own(written, key) && PATTERNS.includes(key)) read.add(key);
			if (all[key] === undefined) throw new NotJudged(`the place ${String(key)} is not filled`);
			return all[key];
		},
	});
	return {
		set,
		// A pattern the entry read that matches no file and no folder judges nothing.
		unmatched() {
			for (const key of read) {
				const gone = unmatched(input.files, written[key]);
				// A list of manifests may be a shipped one naming every kind: one that matches is enough.
				const enough = key === "manifests" && gone.length < [written[key]].flat().length;
				for (const pattern of gone) {
					// One that matched at the merge base has lost what it judged.
					const lost = input.before !== undefined && !unmatched(input.before, [pattern]).length;
					if (enough && lost) unjudged.push({ entry, reason: `the ${key} pattern ${pattern} matched at the merge base and matches nothing` });
					else if (enough) notes.push({ entry, message: `the ${key} pattern ${pattern} matches nothing` });
					else unjudged.push({ entry, reason: `the ${key} pattern ${pattern} matches nothing` });
				}
			}
		},
		// Places the settings at the merge base name and these do not, or settings there that can't be read.
		moved(...keys) {
			const whys = keys.map((key) => renamed(had, key, written[key])).filter(Boolean);
			for (const reason of new Set(whys)) unjudged.push({ entry, reason });
		},
		// In a table where taking in more is the weaker way, the rows the merge base had that take in more now.
		widened(key) {
			const reason = had === null ? renamed(had, key, written[key]) : undefined;
			if (reason) unjudged.push({ entry, reason });
			for (const [row, patterns] of Object.entries(had?.[key] ?? {})) {
				const more = [written[key]?.[row] ?? []].flat().filter((p) => ![patterns].flat().some((old) => within(p, old)));
				if (more.length) unjudged.push({ entry, reason: `the ${key} row of ${row} takes in ${more.join(" and ")}, which it did not at the merge base` });
			}
		},
		files: input.files,
		before: input.before,
		made: made ?? {},
		filled: (name) => places?.[name] !== undefined,
		skip: (reason) => unjudged.push({ entry, reason }),
		// A line that is no finding.
		note: (message) => notes.push({ entry, message }),
		at(path, needle, message) {
			const at = needle && own(input.files, path) ? input.files[path].indexOf(needle) : -1;
			const line = at < 0 ? 1 : input.files[path].slice(0, at).split("\n").length;
			// The files of one Go package give the same finding once.
			if (!found.some((f) => f.path === path && f.message === message)) found.push({ entry, path, line, message });
		},
	};
}

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	const notes = [];
	for (const { entry, options, places, basePlaces, made } of input.entries) {
		if (!own(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		try {
			const x = context(input, options, places, made, found, notJudged, notes, entry, basePlaces);
			ENTRIES[entry](x);
			x.unmatched();
		} catch (e) {
			// One entry's broken file does not take the others' findings with it.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `its files are not in the form it reads (${e.message})` });
		}
		// What was found before a part could not be judged is still found.
		findings.push(...found);
	}
	return { findings, notJudged, ...(notes.length ? { notes } : {}) };
}
