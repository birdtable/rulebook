import { routePermissions } from "../src/route-permissions/index.ts";
import { tester } from "./tester.ts";

const differs = { messageId: "differs", data: { to: "/basket" } };

tester.run("route-permissions", routePermissions, {
  valid: [
    `define({ routes: {}, nav: [...shared, , null] });`,
    `export default { routes: { "/basket": { permission: "basket.read" }, "/help": {} },
      nav: [{ to: "/basket", permission: "basket.read" }, { to: "/help" }, { href: "https://example.com" }] };`,
    `define({ routes: { "/basket": { permission: Permission.read } }, nav: [{ to: "/basket", permission: Permission.read }] });`,
    `export default { nav: [{ to: "/basket" }] };`,
  ],
  invalid: [
    { code: "define({ routes: { \"/basket\": { permission: \"a\" } }, nav: [{ to: `/basket` }] });", errors: [differs] },
    { code: `define({ routes: { "/basket": { permission: "a" } } as const, nav: [{ to: "/basket" }] });`, errors: [differs] },
    { code: `define({ routes: { "/basket": { permission: "a" } satisfies Page }, nav: [{ to: "/basket" }] satisfies Nav[] });`, errors: [differs] },
    { code: `define({ routes: { "/basket": { permission: "a" } }, nav: [{ to: "/basket" } as Nav]! });`, errors: [differs] },
    { code: `export default { routes: { "/basket": { permission: "basket.read" } }, nav: [{ to: "/basket" }] };`, errors: [differs] },
    { code: `export default { routes: { "/basket": {} }, nav: [{ to: "/basket", permission: "basket.read" }] };`, errors: [differs] },
    {
      code: `define({ routes: { "/basket": { permission: "a" } }, nav: [{ label: "Shop", children: [{ to: "/basket", permission: "b" }] }] });`,
      errors: [differs],
    },
  ],
});
