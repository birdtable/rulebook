import path from "node:path";
import { fileURLToPath } from "node:url";
import parser from "@typescript-eslint/parser";
import { Linter, RuleTester } from "eslint";
import { describe, expect, it, test } from "vitest";
import { parsedSignatures } from "../src/parsed-signatures/index.ts";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

// The rule reads types, so its cases stand in a real project on disk.
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "typed");
const filename = path.join(root, "core.ts");
const tester = new RuleTester({
  languageOptions: { parser, parserOptions: { projectService: true, tsconfigRootDir: root } },
});

const red = (where: string, what: string) => [{ messageId: "unparsed", data: { where, what } }];
const clean = (code: string) => ({ code, filename });

tester.run("parsed-signatures", parsedSignatures, {
  valid: [
    clean(`interface User { name: string; tags: string[]; at: Date } export function load(id: string): Promise<User> { throw id; }`),
    clean(`export type Sizes = Record<"s" | "m", number>; export type Totals = Map<string, number>;`),
    clean(`export type Counts = { [key: string]: number };`),
    clean(`interface Node { name: string; children: Node[] } export const root: Node = { name: "a", children: [] };`),
    clean(`export function first<T extends Record<string, unknown>>(items: T[]): T | undefined { return items[0]; }`),
    clean(`function read(raw: unknown): string { return String(raw); } export const name: string = read(1);`),
    clean(`export class Store { private raw: unknown; #more: any; protected extra?: object; size = 1; }`),
    clean(`export type Colour = "red" | (string & {});`),
    clean(`export { type User } from "./adapter.js";`),
    clean(`const loose: any = 1; loose;`),
    clean(`export class Box<T> { static empty = 0; constructor(public value: T) {} }`),
    // A package's generic, as a schema or a mock is: its arguments are its own.
    clean(`import type { Mock } from "vitest"; export declare const spy: Mock<() => any>;`),
    // An adapter's parser takes unknown: it is outside the core.
    { code: `export function parse(raw: unknown): string { return String(raw); }`, filename, options: [{ core: ["**/internal/core/**"] }] },
  ],
  invalid: [
    { code: `export function save(body: unknown): void {}`, filename, options: [{ core: ["**/core.ts"] }], errors: red("save(body)", "unknown") },
    { code: `export function save(body: any): void {}`, filename, errors: red("save(body)", "any") },
    { code: `export function save(body: unknown): void {}`, filename, errors: red("save(body)", "unknown") },
    { code: `export const read = (text: string) => JSON.parse(text);`, filename, errors: red("read()", "any") },
    { code: `export function all(): Promise<unknown[]> { throw 1; }`, filename, errors: red("all()<><>", "unknown") },
    { code: `type Fields = Record<string, unknown>; type Body = Fields; export function save(body: Body): void {}`, filename, errors: red("save(body)", "an untyped record") },
    { code: `export function save(body: object): void {}`, filename, errors: red("save(body)", "an untyped record") },
    { code: `export const empty: {} = 1;`, filename, errors: red("empty", "an untyped record") },
    { code: `type Json = string | number | null | Json[] | { [key: string]: Json }; export function send(body: Json): void {}`, filename, errors: red("send(body)", "raw JSON") },
    { code: `export interface Event { id: string; payload: unknown }`, filename, errors: red("Event.payload", "unknown") },
    { code: `interface Page { rows: { extra: any }[] } export function page(): Page { throw 1; }`, filename, errors: red("page().rows<>.extra", "any") },
    { code: `export type Handler = (event: unknown) => void;`, filename, errors: red("Handler(event)", "unknown") },
    { code: `export class Store { constructor(seed: any) {} }`, filename, errors: red("Store(seed)", "any") },
    { code: `export class Store { put(value: unknown): void {} }`, filename, errors: red("Store.put(value)", "unknown") },
    { code: `interface Raw { a: unknown } export function patch(change: Partial<Raw>): void {}`, filename, errors: red("patch(change).a", "unknown") },
    { code: `export { type Body } from "./adapter.js";`, filename, errors: red("Body", "an untyped record") },
    { code: `export * from "./adapter.js";`, filename, errors: red("Body", "an untyped record") },
    { code: `export default function (input: any): void {}`, filename, errors: red("default(input)", "any") },
  ],
});

test("an empty core, which would judge no file, is refused", () => {
  const run = () =>
    new Linter().verify("export const a = 1;", [
      {
        plugins: { rulebook: { rules: { "parsed-signatures": parsedSignatures } } },
        rules: { "rulebook/parsed-signatures": ["error", { core: [] }] },
      },
    ]);
  expect(run).toThrow(/fewer than 1 items/);
});

test("without type information the run fails", () => {
  const run = () =>
    new Linter().verify("export const a = 1;", [
      { plugins: { rulebook: { rules: { "parsed-signatures": parsedSignatures } } }, rules: { "rulebook/parsed-signatures": "error" } },
    ]);
  expect(run).toThrow(/needs type information/);
});
