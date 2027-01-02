import { storyStates } from "../src/story-states/index.ts";
import { tester } from "./tester.ts";

const options = [{ states: ["Default", "Empty"] }];
const filename = "Basket.stories.tsx";
const missing = (state: string) => ({ messageId: "missing", data: { state } });

tester.run("story-states", storyStates, {
  valid: [
    { code: `export const Page = {};`, options, filename: "Basket.tsx" },
    { code: `export const Default = {}; export const Empty = {};`, options, filename },
    { code: `const a = {}; export { a as Default, a as Empty };`, options, filename },
    { code: `export function Default() {} export class Empty {}`, options, filename },
    { code: `export * from "./shared-states";`, options, filename },
    { code: `export const Default = {}; export * as Empty from "./y";`, options, filename },
  ],
  invalid: [
    { code: `export const Default = {}; export { type E as Empty };`, options, filename, errors: [missing("Empty")] },
    { code: `export * as Extra from "./y";`, options, filename, errors: [missing("Default"), missing("Empty")] },
    { code: `export type * from "./y";`, options, filename, errors: [missing("Default"), missing("Empty")] },
    { code: `export const Default = {}; export type Empty = string;`, options, filename, errors: [missing("Empty")] },
    { code: `export const Default = {}; interface E {} export type { E as Empty };`, options, filename, errors: [missing("Empty")] },
    { code: `export const Default = {};`, options, filename, errors: [missing("Empty")] },
    { code: `export default { title: "Basket" };`, options, filename, errors: [missing("Default"), missing("Empty")] },
    {
      code: `export const Default = {}, Loading = {}, Empty = {}, Error = {}, NoPermission = {}, Phone = {},
        Allowed = {}, Denied = {}, CheckingAccess = {};`,
      filename,
      errors: [missing("Degraded")],
    },
  ],
});
