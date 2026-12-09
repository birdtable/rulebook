import { thinRoute } from "../src/thin-route/index.ts";
import { tester } from "./tester.ts";

// Route, group and module names here are made up (tests.doubles.7).
const inGroup = "src/routes/(billing)/invoices.tsx";
const plain = "src/routes/settings.tsx";

const wired = `import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { InvoicesPage } from "@/modules/billing/pages";
export const Route = createFileRoute("/invoices")({
  validateSearch: z.object({ page: z.number() }),
  loader: ({ context }) => context.queryClient.ensureQueryData(invoicesQuery),
  component: InvoicesPage,
});`;

const long = Array.from({ length: 10 }, (_, i) => `  const step${i} = ${i};`).join("\n");

tester.run("thin-route", thinRoute, {
  valid: [
    { code: wired, filename: inGroup },
    // A route file outside a group imports the page of any module.
    { code: `import { SettingsPage } from "@/modules/account/pages";`, filename: plain },
    // A type-only import brings no page in.
    {
      code: `import type { Invoice } from "@/modules/ledger"; import { type Totals, InvoicesPage } from "@/modules/billing/pages";`,
      filename: inGroup,
    },
    // A layout route imports no page.
    { code: `import { createFileRoute } from "@tanstack/react-router"; export const Route = createFileRoute("/_shell")({});`, filename: plain },
    // The generated route tree and a file outside the routes folder are not read.
    { code: `fetch("/x"); function long() {\n${long}\n}`, filename: "src/routes/routeTree.gen.ts" },
    { code: `const view = <main />; fetch("/x");`, filename: "src/modules/billing/pages.tsx" },
    // A function at the limit.
    { code: `function pick() {\n${long.split("\n").slice(0, 8).join("\n")}\n}`, filename: plain },
    // A wider limit set by option.
    { code: `function pick() {\n${long}\n}`, filename: plain, options: [{ maxLines: 12 }] },
  ],
  invalid: [
    {
      code: `import { InvoicesPage, InvoicePage } from "@/modules/billing/pages";`,
      filename: inGroup,
      errors: [{ messageId: "pages", data: { name: "InvoicePage" } }],
    },
    {
      code: `import { InvoicesPage } from "@/modules/billing/pages"; import { Ledger } from "@/modules/ledger";`,
      filename: plain,
      errors: [{ messageId: "pages", data: { name: "Ledger" } }],
    },
    {
      code: `import { LedgerPage } from "@/modules/ledger/pages";`,
      filename: inGroup,
      errors: [{ messageId: "group", data: { group: "billing", module: "ledger" } }],
    },
    {
      code: `import { LedgerPage } from "~/modules/ledger";`,
      filename: "app/routes/(billing)/ledger.tsx",
      options: [{ routes: "app/routes", aliases: ["~/modules"] }],
      errors: [{ messageId: "group", data: { group: "billing", module: "ledger" } }],
    },
    {
      code: `export const Route = createFileRoute("/x")({ loader: () => fetch("/invoices") });`,
      filename: plain,
      errors: [{ messageId: "fetch" }],
    },
    {
      code: `function View() { const rows = useSuspenseQuery(invoicesQuery); return rows; }`,
      filename: plain,
      errors: [{ messageId: "hook", data: { name: "useSuspenseQuery" } }],
    },
    {
      code: `export const Route = createFileRoute("/x")({ component: () => <main><h1>Invoices</h1></main> });`,
      filename: inGroup,
      errors: [{ messageId: "markup" }],
    },
    {
      code: `export const Route = createFileRoute("/x")({ component: () => <><Page /></> });`,
      filename: inGroup,
      errors: [{ messageId: "markup" }],
    },
    {
      code: `function pick() {\n${long}\n}`,
      filename: plain,
      errors: [{ messageId: "long", data: { name: "pick", lines: "12", max: "10" } }],
    },
  ],
});
