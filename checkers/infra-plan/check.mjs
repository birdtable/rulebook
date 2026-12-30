// The rulebook's checks over what a build and a plan wrote: the infrastructure plan, the built function
// bundles and the bundler's list of what it put in. check(input) reads nothing but input.
import { NotJudged, openInput } from "./input.mjs";

const DEFAULTS = { limits: "bundle-limits.json", notices: "THIRD_PARTY_NOTICES.md" };

// A resource that holds data or identities: taking it away, or making it anew, loses what it holds.
const STATE = [
	// Databases.
	/^aws:rds\/(instance|cluster|clusterInstance):/,
	/^aws:dynamodb\/(table|globalTable):/,
	/^aws:(docdb|neptune)\/cluster:/,
	/^cloudflare:index\/(d1Database|workersKvNamespace):/,
	/^aws:(redshift|dsql)\/cluster:/,
	/^aws:(opensearch|elasticsearch)\/domain:/,
	// Buckets and file systems.
	/^aws:efs\/fileSystem:/,
	/^aws:s3\/(bucket|bucketV2):/,
	/^cloudflare:index\/r2Bucket:/,
	// Queues and streams.
	/^aws:sqs\/queue:/,
	/^aws:kinesis\/stream:/,
	/^cloudflare:index\/queue:/,
	// Identities.
	/^aws:cognito\/(userPool|identityPool):/,
];

// What takes the old resource away. A replacement shows as more than one step.
const LOSES = new Set(["delete", "replace", "create-replacement", "delete-replaced"]);

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function lineAt(text, part) {
	const at = text.indexOf(part);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
}

function json(path, text) {
	if (typeof text !== "string") throw new NotJudged(`${path} is not text`);
	try {
		return JSON.parse(text);
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

function madeFile(x, name, what) {
	const file = x.made[name];
	if (typeof file?.path !== "string" || Array.isArray(file.files)) throw new NotJudged(`${what} was not made in this run`);
	return file;
}

function tracked(x, path) {
	if (!own(x.files, path)) throw new NotJudged(`${path} is not there`);
	return x.files[path];
}

// `sst diff --json`: a list of the steps that change something.
function plan(x) {
	const file = madeFile(x, "plan", "the plan");
	const steps = json(file.path, file.text);
	if (!Array.isArray(steps) || !steps.every((s) => plain(s) && typeof s.op === "string" && typeof s.urn === "string" && typeof s.type === "string")) {
		throw new NotJudged(`${file.path} is not a list of steps, each with op, urn and type`);
	}
	const told = new Set();
	for (const { op, urn, type } of steps) {
		if (!LOSES.has(op) || told.has(urn) || !STATE.some((r) => r.test(type))) continue;
		told.add(urn);
		x.at(file.path, lineAt(file.text, `"${urn}"`), `the plan ${op === "delete" ? "deletes" : "replaces"} ${urn}, which holds state`);
	}
}

// One bundle is one entry of the built folder, a file or a folder, and its size is the sum of its files.
function bundles(x) {
	const { path, files } = x.made.bundles ?? {};
	if (typeof path !== "string" || !Array.isArray(files)) throw new NotJudged("the bundles were not made in this run; build first");
	const sizes = new Map();
	for (const file of files) {
		if (file.path.endsWith(".map")) continue;
		const name = file.path.slice(path.length).split("/")[0];
		sizes.set(name, (sizes.get(name) ?? 0) + file.bytes);
	}
	if (sizes.size === 0) throw new NotJudged(`${path} holds no bundle`);
	const text = tracked(x, x.set.limits);
	const limits = json(x.set.limits, text);
	if (!plain(limits) || !Object.values(limits).every((n) => Number.isSafeInteger(n) && n >= 0)) {
		throw new NotJudged(`${x.set.limits} is not a map of bundle names to limits in bytes`);
	}
	for (const [name, size] of sizes) {
		if (!own(limits, name)) x.at(x.set.limits, 1, `the bundle ${name} has no limit`);
		else if (size > limits[name]) x.at(x.set.limits, lineAt(text, JSON.stringify(name)), `the bundle ${name} is ${size} bytes, over its limit of ${limits[name]}`);
	}
	for (const name of Object.keys(limits)) {
		if (!sizes.has(name)) x.skip(`${x.set.limits} names ${name}, which was not built`);
	}
}

// What esbuild's metafiles say it put into the outputs: name to the versions its paths tell, if they tell any.
// One metafile, or a folder of them where one notices file covers more than one bundle.
function bundled(x) {
	const { path, files, text } = x.made.metafile ?? {};
	if (typeof path !== "string") throw new NotJudged("the bundler's list was not made in this run");
	const metas = Array.isArray(files) ? files.filter((f) => f.path.endsWith(".json")) : [{ path, text }];
	if (metas.length === 0) throw new NotJudged(`${path} holds no metafile`);
	const packages = new Map();
	for (const file of metas) {
		const { outputs } = json(file.path, file.text) ?? {};
		if (!plain(outputs)) throw new NotJudged(`${file.path} is no esbuild metafile: it has no outputs`);
		for (const output of Object.values(outputs)) {
			for (const [source, { bytesInOutput }] of Object.entries(output.inputs ?? {})) {
				const at = source.lastIndexOf("node_modules/");
				if (at < 0 || !(bytesInOutput > 0)) continue;
				const [first, second] = source.slice(at + "node_modules/".length).split("/");
				const name = first.startsWith("@") ? `${first}/${second}` : first;
				const version = /node_modules\/\.pnpm\/@?[^@/]+@([^_(/]+)/.exec(source)?.[1];
				if (!packages.has(name)) packages.set(name, new Set());
				if (version) packages.get(name).add(version);
			}
		}
	}
	return packages;
}

// A package is named in the notices by a line that is name@version, as a heading or alone.
const NAMED = /^(?:#{1,6}[ \t]+)?((?:@[\w.-]+\/)?[\w.-]+)@(\d[\w.+-]*)[ \t]*\r?$/gm;

function notices(x) {
	const packages = bundled(x);
	const text = tracked(x, x.set.notices);
	if (typeof text !== "string") throw new NotJudged(`${x.set.notices} is not text`);
	const named = [...text.matchAll(NAMED)].map((m) => ({ name: m[1], version: m[2], line: text.slice(0, m.index).split("\n").length }));
	if (named.length === 0 && packages.size > 0 && text.trim() !== "") throw new NotJudged(`${x.set.notices} has no line of the form name@version`);
	for (const [name, versions] of packages) {
		const listed = named.filter((n) => n.name === name);
		if (listed.length === 0) x.at(x.set.notices, 1, `${name} is bundled and not in the notices`);
		for (const version of versions) {
			if (listed.length > 0 && !listed.some((n) => n.version === version)) x.at(x.set.notices, listed[0].line, `${name}@${version} is bundled and the notices name another version`);
		}
	}
	for (const { name, version, line } of named) {
		const versions = packages.get(name);
		if (!versions) x.at(x.set.notices, line, `${name}@${version} is in the notices and not bundled`);
		else if (versions.size > 0 && !versions.has(version)) x.at(x.set.notices, line, `${name}@${version} is in the notices and that version is not bundled`);
	}
}

export const ENTRIES = {
	"lambda-bundle-1": bundles,
	"sst-deploy-2-plan": plan,
	"supply-licences-6": notices,
};

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places, made } of input.entries) {
		const run = own(ENTRIES, entry) ? ENTRIES[entry] : undefined;
		if (!run) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		try {
			run({ set: { ...DEFAULTS, ...options, ...places }, files: input.files, made: made ?? {}, skip: (reason) => notJudged.push({ entry, reason }), at: (path, line, message) => findings.push({ entry, path, line, message }) });
		} catch (e) {
			// A file of another shape than the entry reads costs that entry only.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
