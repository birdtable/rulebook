// arch.layers.3: every source file lies in exactly one declared layer, and the boundary tool parsed it.
import { NotJudged } from "./input.mjs";
import { imports, matcher, sources } from "./modules.mjs";

export function exactlyOne(x) {
	const layers = Object.entries(x.set.layers).map(([name, patterns]) => [name, matcher(patterns)]);
	const all = sources(x);
	if (!all.length) throw new NotJudged("the tree holds no source file");
	for (const p of all) {
		const in_ = layers.filter(([, matches]) => matches(p)).map(([name]) => name);
		if (in_.length === 0) x.at(p, "", `${p} is in no layer`);
		if (in_.length > 1) x.at(p, "", `${p} is in ${in_.length} layers: ${in_.join(", ")}`);
	}
	// Read for its shortfall alone: a file the tool did not parse was not held to any edge.
	imports(x, all);
}
