// The plugin object ESLint loads: the rulebook's rules under one namespace.
import type { ESLint } from "eslint";
import { cachePolicy } from "../cache-policy/index.ts";
import { comparesContract } from "../compares-contract/index.ts";
import { inlineDirective } from "../inline-directive/index.ts";
import { knownMessageKeys } from "../known-message-keys/index.ts";
import { moduleBoundary } from "../module-boundary/index.ts";
import { noWarnSeverity } from "../no-warn-severity/index.ts";
import { oneNetworkModule } from "../one-network-module/index.ts";
import { ownedEvents } from "../owned-events/index.ts";
import { parsedSignatures } from "../parsed-signatures/index.ts";
import { registeredEvents } from "../registered-events/index.ts";
import { routePermissions } from "../route-permissions/index.ts";
import { runtimeGlobals } from "../runtime-globals/index.ts";
import { storyStates } from "../story-states/index.ts";
import { terminalQuestion } from "../terminal-question/index.ts";

// plugin holds every rule of the package by the name a config sets it under,
// as `rulebook/<name>`. It is a plain value: importing it reads nothing and
// starts nothing.
export const plugin = {
  meta: {
    name: "eslint-plugin-rulebook",
    version: "0.1.0",
    namespace: "rulebook",
  },
  rules: {
    "no-warn-severity": noWarnSeverity,
    "module-boundary": moduleBoundary,
    "one-network-module": oneNetworkModule,
    "cache-policy": cachePolicy,
    "compares-contract": comparesContract,
    "runtime-globals": runtimeGlobals,
    "registered-events": registeredEvents,
    "owned-events": ownedEvents,
    "known-message-keys": knownMessageKeys,
    "route-permissions": routePermissions,
    "story-states": storyStates,
    "parsed-signatures": parsedSignatures,
    "inline-directive": inlineDirective,
    "terminal-question": terminalQuestion,
  },
} satisfies ESLint.Plugin;
