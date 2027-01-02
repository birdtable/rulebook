// The rulebook's checks over a project's dependency records. check(input) reads nothing but input.
import * as age from "./age.mjs";
import * as health from "./health.mjs";
import * as peers from "./peers.mjs";
import * as platform from "./platform.mjs";
import * as shared from "./shared-package.mjs";
import { run } from "./read.mjs";

// Rule data an option may replace, and the names pnpm gives its own files.
const DEFAULTS = { ...age.DEFAULTS, ...health.DEFAULTS, ...peers.DEFAULTS, ...platform.DEFAULTS, ...shared.DEFAULTS };

export const ENTRIES = {
	"supply-age-3": age.waived,
	"supply-health-2": health.preStable,
	"supply-install-5": peers.peerLag,
	"supply-intake-7": platform.replacedByPlatform,
	"supply-intake-10": platform.testOnlyShipped,
	"supply-bumps-6": shared.versioned,
	"supply-bumps-7": shared.toolsPlaced,
};

// The made files of an entry stand beside its options, so that the shared run hands them to it.
export const check = (input) =>
	run(ENTRIES, { ...input, entries: (input.entries ?? []).map((one) => ({ ...one, options: { ...one.options, made: one.made ?? {} } })) }, DEFAULTS);
