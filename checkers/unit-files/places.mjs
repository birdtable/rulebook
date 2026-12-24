// Which paths a named place takes. Every folder that reads places holds this same file.

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

// A place is a glob, a file or a folder.
export const taken = (places) => {
	const patterns = places.flatMap((place) => (place.includes("*") ? [place] : [place.replace(/\/+$/, ""), `${place.replace(/\/+$/, "")}/**`])).map(glob);
	return (path) => patterns.some((pattern) => pattern.test(path));
};
