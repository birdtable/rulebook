// The plugin object ESLint loads: the rulebook's rules under one namespace.
import type { ESLint } from "eslint";
import { cachePolicy } from "../cache-policy/index.ts";
import { moduleBoundary } from "../module-boundary/index.ts";
import { noWarnSeverity } from "../no-warn-severity/index.ts";
import { oneNetworkModule } from "../one-network-module/index.ts";
import { serverText } from "../server-text/index.ts";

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
    "server-text": serverText,
  },
} satisfies ESLint.Plugin;
