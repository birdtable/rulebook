// Each entry goes red on what its rule forbids, stays green without it, and never passes unjudged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check, ENTRIES } from "../check.mjs";

const run = (entry, made, files = {}) => check({ entries: [{ entry, made }], files });
const paths = (got) => got.findings.map((f) => [f.line, f.message]);

const step = (op, type, name = "a") => ({ op, urn: `urn:pulumi:prod::app::${type}::${name}`, type });
const planOf = (...steps) => ({ plan: { path: "sst-plan.json", text: JSON.stringify(steps, null, 2) } });

test("a plan that deletes or replaces what holds state is red, once a resource", () => {
	for (const op of ["delete", "replace", "create-replacement", "delete-replaced"]) {
		for (const type of ["aws:dynamodb/table:Table", "aws:s3/bucketV2:BucketV2", "aws:sqs/queue:Queue", "aws:cognito/userPool:UserPool", "aws:opensearch/domain:Domain", "aws:elasticsearch/domain:Domain", "aws:redshift/cluster:Cluster", "aws:dsql/cluster:Cluster", "aws:efs/fileSystem:FileSystem"]) {
			assert.equal(run("sst-deploy-2-plan", planOf(step(op, type))).findings.length, 1, `${op} ${type}`);
		}
	}
	const twice = run("sst-deploy-2-plan", planOf(step("delete-replaced", "aws:sqs/queue:Queue"), step("replace", "aws:sqs/queue:Queue")));
	assert.equal(twice.findings.length, 1);
});

test("a plan that changes state in place, or takes away what holds none, is green", () => {
	const got = run("sst-deploy-2-plan", planOf(step("update", "aws:dynamodb/table:Table"), step("create", "aws:s3/bucket:Bucket"), step("delete", "aws:lambda/function:Function"), step("delete", "aws:s3/bucketObject:BucketObject")));
	assert.deepEqual(got, { findings: [], notJudged: [] });
});

test("a plan of another shape is not judged", () => {
	for (const text of ["{}", "[1]", '[{"op":"delete"}]', "no"]) {
		const got = run("sst-deploy-2-plan", { plan: { path: "sst-plan.json", text } });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1], text);
	}
});

const out = (...files) => ({ bundles: { path: "out/", files: files.map(([name, bytes]) => ({ path: `out/${name}`, bytes, text: null })) } });
const limits = (map) => ({ "bundle-limits.json": JSON.stringify(map, null, 2) });

test("a bundle over its limit, or with none, is red; a folder is the sum of its files", () => {
	const made = out(["api/index.js", 60], ["api/more.js", 50], ["api/index.js.map", 900]);
	assert.deepEqual(run("lambda-bundle-1", made, limits({ api: 110 })), { findings: [], notJudged: [] });
	assert.deepEqual(paths(run("lambda-bundle-1", made, limits({ api: 109 }))), [[2, "the bundle api is 110 bytes, over its limit of 109"]]);
	assert.deepEqual(paths(run("lambda-bundle-1", out(["job.zip", 1]), limits({}))), [[1, "the bundle job.zip has no limit"]]);
});

test("a limit that is no number of bytes, or that names nothing built, is not judged", () => {
	for (const map of [{ api: "1 MB" }, { api: -1 }, { api: 1.5 }, []]) {
		assert.equal(run("lambda-bundle-1", out(["api", 1]), limits(map)).notJudged.length, 1, JSON.stringify(map));
	}
	assert.equal(run("lambda-bundle-1", out(["api", 1]), limits({ api: 1, gone: 1 })).notJudged.length, 1);
	assert.equal(run("lambda-bundle-1", out(), limits({})).notJudged.length, 1);
});

const meta = (...sources) => ({ metafile: { path: "meta.json", text: JSON.stringify({ outputs: { "a.js": { inputs: Object.fromEntries(sources.map(([path, bytesInOutput]) => [path, { bytesInOutput }])) } } }) } });
const notices = (text) => ({ "THIRD_PARTY_NOTICES.md": text });

test("the notices name what is bundled, no less and no more", () => {
	const made = meta(["src/a.ts", 5], ["node_modules/.pnpm/@s+p@2.0.0/node_modules/@s/p/i.js", 5], ["node_modules/left/i.js", 5], ["node_modules/shaken/i.js", 0]);
	assert.deepEqual(run("supply-licences-6", made, notices("# Notices\n\n## @s/p@2.0.0\nMIT\n\nleft@1.3.0\nMIT\n")), { findings: [], notJudged: [] });
	const got = run("supply-licences-6", made, notices("## @s/p@1.0.0\n## gone@1.0.0\n"));
	assert.deepEqual(got.findings.map((f) => f.message), [
		"@s/p@2.0.0 is bundled and the notices name another version",
		"left is bundled and not in the notices",
		"@s/p@1.0.0 is in the notices and that version is not bundled",
		"gone@1.0.0 is in the notices and not bundled",
	]);
});

test("a folder of metafiles is judged as one list", () => {
	const one = (name) => ({ path: `meta/${name}.json`, text: meta([`node_modules/${name}/i.js`, 5]).metafile.text });
	const made = { metafile: { path: "meta/", files: [one("left"), one("right")] } };
	assert.deepEqual(run("supply-licences-6", made, notices("left@1.0.0\nright@1.0.0\n")), { findings: [], notJudged: [] });
	assert.equal(run("supply-licences-6", made, notices("left@1.0.0\n")).findings.length, 1);
	assert.equal(run("supply-licences-6", { metafile: { path: "meta/", files: [] } }, notices("")).notJudged.length, 1);
});

test("notices in another form, and a list that is no metafile, are not judged", () => {
	const made = meta(["node_modules/left/i.js", 5]);
	assert.equal(run("supply-licences-6", made, notices("left 1.3.0, MIT")).notJudged.length, 1);
	assert.equal(run("supply-licences-6", { metafile: { path: "meta.json", text: "[]" } }, notices("")).notJudged.length, 1);
});

for (const entry of Object.keys(ENTRIES)) {
	test(`${entry} over an empty project is not judged`, () => {
		const got = run(entry, undefined);
		assert.deepEqual([got.findings, got.notJudged.map((n) => n.entry)], [[], [entry]]);
	});
}
