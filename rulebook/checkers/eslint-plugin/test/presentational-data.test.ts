import { presentationalData } from "../src/presentational-data/index.ts";
import { tester } from "./tester.ts";

// Part and folder names here are made up (tests.doubles.7).
const part = "src/components/invoice-row.tsx";
const nested = "src/components/forms/amount-field.tsx";
const container = "src/modules/billing/invoice-list.container.tsx";

tester.run("presentational-data", presentationalData, {
  valid: [
    // A part that takes its data as props, and imports other parts and packages.
    { code: `import { Badge } from "./badge.tsx"; import { clsx } from "clsx"; export const Row = (p: { total: string }) => p.total;`, filename: part },
    // Another part, in a folder of the presentational folder named like a data folder.
    { code: `import { Cart } from "../store/cart.tsx";`, filename: nested },
    // A package whose name reads like a data folder is not one.
    { code: `import { createStore } from "store";`, filename: part },
    { code: `import { useState } from "react"; const [open, setOpen] = useState(false);`, filename: part },
    // A container outside the presentational folder fetches.
    { code: `import { client } from "@/api/client.ts"; const rows = useQuery({ queryKey: ["rows"], queryFn: () => fetch("/rows") });`, filename: container },
    // fetch bound by the file itself is not the global one.
    { code: `const fetch = (n: number) => n; fetch(1);`, filename: part },
    { code: `function show(fetch: (n: number) => number) { return fetch(1); }`, filename: part },
    // A hook whose name only starts like a query hook.
    { code: `const client = useQueryClient();`, filename: part },
    // Another folder set as the presentational one.
    { code: `fetch("/rows");`, filename: part, options: [{ folder: "src/ui" }] },
  ],
  invalid: [
    {
      code: `import { client } from "../api/client.ts";`,
      filename: part,
      errors: [{ messageId: "import", data: { source: "../api/client.ts", folder: "api" } }],
    },
    {
      code: `import { session } from "@/store/session.ts";`,
      filename: part,
      errors: [{ messageId: "import", data: { source: "@/store/session.ts", folder: "store" } }],
    },
    {
      code: `export * from "~/modules/billing/queries/rows.ts";`,
      filename: part,
      errors: [{ messageId: "import", data: { source: "~/modules/billing/queries/rows.ts", folder: "queries" } }],
    },
    {
      code: `const rows = await import("../../api/rows.ts");`,
      filename: nested,
      errors: [{ messageId: "import", data: { source: "../../api/rows.ts", folder: "api" } }],
    },
    {
      code: `import { rows } from "@/data/rows.ts";`,
      filename: part,
      options: [{ data: ["data"] }],
      errors: [{ messageId: "import", data: { source: "@/data/rows.ts", folder: "data" } }],
    },
    { code: `const rows = await fetch("/rows");`, filename: part, errors: [{ messageId: "fetch" }] },
    { code: `const rows = await window.fetch("/rows");`, filename: nested, errors: [{ messageId: "fetch" }] },
    { code: `const rows = await globalThis.fetch("/rows");`, filename: part, errors: [{ messageId: "fetch" }] },
    {
      code: `const rows = useQuery({ queryKey: ["rows"] });`,
      filename: part,
      errors: [{ messageId: "hook", data: { name: "useQuery" } }],
    },
    {
      code: `const rows = useSuspenseInfiniteQuery(options);`,
      filename: part,
      errors: [{ messageId: "hook", data: { name: "useSuspenseInfiniteQuery" } }],
    },
    {
      code: `const save = useMutation({ mutationFn: send });`,
      filename: part,
      errors: [{ messageId: "hook", data: { name: "useMutation" } }],
    },
  ],
});
