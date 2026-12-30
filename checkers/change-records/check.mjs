// The rulebook's checks that a change brings its record. check(input) reads nothing but input.
import * as intake from "./intake.mjs";
import * as bans from "./bans.mjs";
import * as surfaces from "./surfaces.mjs";
import * as docs from "./docs.mjs";
import * as refactor from "./refactor.mjs";
import * as ids from "./ids.mjs";
import * as budgets from "./budgets.mjs";
import * as bumps from "./bumps.mjs";
import { run } from "./read.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
const DEFAULTS = { ...intake.DEFAULTS, ...ids.DEFAULTS, ...bumps.DEFAULTS };

export const ENTRIES = {
	"supply-intake-3": intake.newModule,
	"supply-intake-8": bans.banList,
	"web-delivery-5": surfaces.signed,
	"docs-samples-3": docs.touched,
	"arch-structure-8": refactor.contractFirst,
	"arch-decisions-5": ids.slugs,
	"daemon-resilience-7": budgets.measured,
	"supply-bumps-1": bumps.alone,
};

export const check = (input) => run(ENTRIES, input, DEFAULTS);
