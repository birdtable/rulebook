import { moduleBoundary } from "../src/module-boundary/index.ts";
import { tester } from "./tester.ts";

// Module names here are made up (tests.doubles.7).
const options = [{ root: "src/modules", aliases: ["@/modules"], entries: ["pages"] }];
const inBilling = "src/modules/billing/handler/list.ts";
const inRoutes = "src/routes/billing.tsx";

tester.run("module-boundary", moduleBoundary, {
  valid: [
    // An export that names no source, and a package as long as an alias.
    { code: `export const total = 1;`, filename: inBilling, options },
    { code: `import { x } from "some-library/internal/thing.ts";`, filename: inBilling, options },
    { code: `import { Ledger } from "@/modules/billing/../ledger";`, filename: inBilling, options },
    // A module's own files, by relative path.
    { code: `import { total } from "../core/total.ts";`, filename: inBilling, options },
    // Another module through its public entry, and a listed entry file.
    { code: `import { Invoice } from "@/modules/ledger";`, filename: inBilling, options },
    { code: `import { InvoicePage } from "@/modules/billing/pages.tsx";`, filename: inRoutes, options },
    { code: `export { Ledger } from "@/modules/ledger";`, filename: inBilling, options },
    // A module's own file by its alias, and another's index written out.
    { code: `import { total } from "@/modules/billing/core/total.ts";`, filename: inBilling, options },
    { code: `import { Ledger } from "@/modules/ledger/index.ts";`, filename: inBilling, options },
    { code: `import { Ledger } from "@/modules/ledger/index";`, filename: inBilling, options },
    // A path outside the modules folder, and a package.
    { code: `import { format } from "../../../lib/format.ts";`, filename: inBilling, options },
    { code: `import { z } from "zod";`, filename: inBilling, options },
    // With no options, a module's own files still pass.
    { code: `import { total } from "../core/total.ts";`, filename: inBilling },
    // A module's own files by the alias, and another module's index written out.
    { code: `import { total } from "@/modules/billing/core/total";`, filename: "src/modules/billing/x.ts", options: [{ aliases: ["@/modules"] }] },
    { code: `import { Ledger } from "@/modules/ledger/index.ts";`, filename: "src/modules/billing/x.ts", options: [{ aliases: ["@/modules"] }] },
  ],
  invalid: [
    // Two slashes after the alias name the same file.
    {
      code: `import { post } from "@/modules//ledger/core/post.ts";`,
      filename: inBilling,
      options,
      errors: [{ messageId: "deep", data: { module: "ledger", entry: "@/modules/ledger" } }],
    },
    {
      code: `import { post } from "@/modules/billing/../ledger/core/post.ts";`,
      filename: inBilling,
      options,
      errors: [{ messageId: "deep", data: { module: "ledger", entry: "@/modules/ledger" } }],
    },
    {
      code: `import { post } from "@/modules/ledger/core/post.ts";`,
      filename: inBilling,
      options,
      errors: [{ messageId: "deep", data: { module: "ledger", entry: "@/modules/ledger" } }],
    },
    {
      code: `import { post } from "../../ledger/core/post.ts";`,
      filename: inBilling,
      options,
      errors: [{ messageId: "relative", data: { module: "ledger" } }],
    },
    {
      // A relative path is refused even to the other module's index.
      code: `import { Ledger } from "../../ledger/index.ts";`,
      filename: inBilling,
      options,
      errors: [{ messageId: "relative", data: { module: "ledger" } }],
    },
    {
      code: `import { InvoicePage } from "../modules/billing/pages.tsx";`,
      filename: inRoutes,
      options,
      errors: [{ messageId: "relative", data: { module: "billing" } }],
    },
    {
      code: `export * from "@/modules/ledger/repository/store.ts";`,
      filename: inBilling,
      options,
      errors: [{ messageId: "deep", data: { module: "ledger", entry: "@/modules/ledger" } }],
    },
    {
      code: `const page = () => import("@/modules/billing/internal/page.tsx");`,
      filename: inRoutes,
      options,
      errors: [{ messageId: "deep", data: { module: "billing", entry: "@/modules/billing" } }],
    },
    {
      // An entry name deeper than the module's folder is not its entry.
      code: `import { InvoicePage } from "@/modules/billing/ui/pages.tsx";`,
      filename: inRoutes,
      options,
      errors: [{ messageId: "deep", data: { module: "billing", entry: "@/modules/billing" } }],
    },
  ],
});
