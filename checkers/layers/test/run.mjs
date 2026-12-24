// What the tests of this folder share.
import { asRunner } from "../../runner-input.mjs";
import { check } from "../check.mjs";

export const pairsCheck = (input) => check(asRunner(input));

// Where each rule's files lie in its pair.
export const places = {
	layers: { core: ["src/core/**"], adapter: ["src/adapter/**"] },
	"module-manifests": ["src/modules/*/manifest.ts"],
	composition: "src/shell/compose.ts",
	"module-graph": "graph.json",
	"app-shell": ["src/shell/**"],
	"app-router": ["src/shell/router.ts"],
	"module-entries": ["src/modules/*/index.ts"],
	"module-pages": ["src/modules/*/pages/**"],
	"domain-modules": ["src/domains/*"],
	manifests: ["**/go.mod", "**/package.json", "go.mod", "package.json"],
	"library-adapters": { mailer: ["src/adapter/**"] },
	"port-files": ["src/port/**"],
	"target-architecture": "docs/architecture.md",
};

// One entry over files, with a report listing the imports given.
export const one = (entry, files, { imports, layers = ["core", "adapter"], before, placed = places } = {}) =>
	pairsCheck({
		entries: [{ entry, places: placed, made: imports ? { boundaries: { path: "b.json", text: JSON.stringify({ layers, files: imports }) } } : {} }],
		files,
		before,
	});
