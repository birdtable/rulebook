// arch.layers.2: every declared layer is held by a lint rule or a repository test. No linter reads its own
// config, so the layers held are what the boundary tool says in its report.
import { NotJudged } from "./input.mjs";
import { SCRIPTS, matcher, report, sources } from "./modules.mjs";

export function enforced(x) {
	const layers = Object.entries(x.set.layers);
	if (!layers.length) throw new NotJudged("the layer table holds no layer");
	const all = sources(x);
	if (!all.length) throw new NotJudged("the tree holds no source file");
	const { layers: read, unread: without = [] } = report(x);
	if (read === undefined) throw new NotJudged("no boundary rules of the project were read");
	const held = new Set(read);
	for (const [name, patterns] of layers) {
		if (held.has(name)) continue;
		const mine = all.filter(matcher(patterns));
		const unread = mine.find((path) => !SCRIPTS.some((ending) => path.endsWith(ending)));
		const elsewhere = mine.find((path) => without.some((folder) => !folder || path.startsWith(`${folder}/`)));
		if (unread !== undefined) x.skip(`what holds the layer ${name} is not read: it holds ${unread}`);
		else if (elsewhere !== undefined) x.skip(`what holds the layer ${name} is not read: ${elsewhere} was cruised without the project's rules`);
		else x.at(mine[0] ?? all[0], "", `no lint rule or test holds the layer ${name}`);
	}
}
