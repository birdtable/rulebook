// arch.ports.8: a domain module imports another only from a file under its own ports folder. The contract is
// data: the patterns of the domain folders.
import { NotJudged } from "./input.mjs";
import { dirname, imports, matcher, place, sources } from "./modules.mjs";

export function domains(x) {
	const is = matcher(x.set["domain-modules"]);
	// The outermost folder above a path, or the path itself, that a pattern names.
	const domain = (path) => {
		const parts = path.split("/");
		return parts.map((_, i) => parts.slice(0, i + 1).join("/")).find(is);
	};
	const all = sources(x);
	if (new Set(all.map((p) => domain(dirname(p))).filter(Boolean)).size < 2) throw new NotJudged("the tree holds fewer than two domain modules");
	for (const [from, to] of imports(x, all.filter((p) => domain(dirname(p))))) {
		const own = domain(dirname(from));
		const other = domain(to);
		if (other === undefined || other === own || from.startsWith(`${own}/${x.set.portsFolder}/`)) continue;
		x.at(place(from), "", `${place(from)} imports ${place(to)} of ${other}; only a file under ${own}/${x.set.portsFolder}/ reaches another domain`);
	}
}
