import path from "node:path";
import { RuleTester } from "eslint";
import parser from "@typescript-eslint/parser";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { coreSignature, typeFlagAny, typeFlagUnknown } from "../src/core-signature/index.ts";
import { tester } from "./tester.ts";

// Module and type names here are made up (tests.doubles.7). The files exist
// only as the code each case hands the parser, read under test/typed's
// tsconfig.
const root = path.join(import.meta.dirname, "typed");
const core = path.join(root, "src/modules/ledger/core/post.ts");
const handler = path.join(root, "src/modules/ledger/handler/post.ts");

const typed = new RuleTester({
  languageOptions: {
    parser,
    ecmaVersion: "latest",
    sourceType: "module",
    parserOptions: {
      projectService: { allowDefaultProject: ["src/modules/*/core/*.ts", "src/modules/*/handler/*.ts"], defaultProject: path.join(root, "tsconfig.json") },
      tsconfigRootDir: root,
    },
  },
});

describe("the type flags the rule reads by value", () => {
  it("are the installed compiler's", () => {
    expect(typeFlagAny).toBe(ts.TypeFlags.Any);
    expect(typeFlagUnknown).toBe(ts.TypeFlags.Unknown);
  });
});

const bad = (what: string, kind: string) => ({ messageId: "bad", data: { what, kind } });

typed.run("core-signature", coreSignature, {
  valid: [
    {
      code: `export interface Entry { id: string; amount: number }
export function post(entry: Entry): Promise<Entry> { return Promise.resolve(entry); }
export const each = (visit: (entry: Entry) => void): void => visit({ id: "a", amount: 1 });
export type Totals = Record<string, number>;`,
      filename: core,
    },
    // Outside core, the edge parses: any and unknown are its business.
    { code: `export function parse(body: unknown): any { return JSON.parse(String(body)); }`, filename: handler },
    // What is not exported is not a signature.
    { code: `function read(raw: unknown): string { return String(raw); }\nexport const label = read(1);`, filename: core },
    {
      code: `export class Ledger {
  #cache: unknown;
  private seed: any;
  protected parse(raw: unknown): unknown { return raw; }
  constructor(name: string) { this.seed = name; this.#cache = name; }
  total(): number { return 1; }
}`,
      filename: core,
    },
    // Another folder named as core.
    { code: `export function post(entry: any): void {}`, filename: core, options: [{ folder: "domain" }] },
  ],
  invalid: [
    { code: `export function post(entry: any): void {}`, filename: core, errors: [bad("the parameter entry of post", "any")] },
    {
      code: `export const post = (entry: unknown): string => String(entry);`,
      filename: core,
      errors: [bad("the parameter entry of post", "unknown")],
    },
    {
      code: `export async function load(): Promise<unknown> { return 1; }`,
      filename: core,
      errors: [bad("the return of load", "unknown")],
    },
    {
      // An alias over a record is read as the record.
      code: `type Bag = Record<string, unknown>;\nexport function save(bag: Bag): void {}`,
      filename: core,
      errors: [bad("the parameter bag of save", "an untyped record")],
    },
    {
      code: `export function all(...rows: unknown[]): void {}`,
      filename: core,
      errors: [bad("the parameter rows of all", "unknown")],
    },
    {
      code: `export function rows(): Array<{ [key: string]: any }> { return []; }`,
      filename: core,
      errors: [bad("the return of rows", "an untyped record")],
    },
    {
      code: `export function pick(entry: string | undefined | any): void {}`,
      filename: core,
      errors: [bad("the parameter entry of pick", "any")],
    },
    {
      // A union stays a union here: the rule reads each member.
      code: `export function pick(entry: string | Record<string, unknown>): void {}`,
      filename: core,
      errors: [bad("the parameter entry of pick", "an untyped record")],
    },
    {
      code: `export function merge(entry: { id: string } & { [key: string]: any }): void {}`,
      filename: core,
      errors: [bad("the parameter entry of merge", "an untyped record")],
    },
    { code: `export const raw = JSON.parse("{}");`, filename: core, errors: [bad("the value raw", "any")] },
    {
      code: `export interface Posted { id: string; data: unknown }`,
      filename: core,
      errors: [bad("the property Posted.data", "unknown")],
    },
    { code: `export type Payload = unknown;`, filename: core, errors: [bad("the type Payload", "unknown")] },
    { code: `export type Fields = Record<string, any>;`, filename: core, errors: [bad("the type Fields", "an untyped record")] },
    {
      code: `export class Store {
  constructor(seed: any) {}
  get(key: string): Promise<any> { return Promise.resolve(key); }
  rows: unknown[] = [];
}`,
      filename: core,
      errors: [bad("the parameter seed of the constructor of Store", "any"), bad("the return of Store.get", "any"), bad("the property Store.rows", "unknown")],
    },
    {
      code: `export default function (entry: any): void {}`,
      filename: core,
      errors: [bad("the parameter entry of the default export", "any")],
    },
  ],
});

// With no program from the parser, the rule says it needs one.
tester.run("core-signature without types", coreSignature, {
  valid: [{ code: `export function post(entry: any): void {}`, filename: "src/modules/ledger/handler/post.ts" }],
  invalid: [{ code: `export function post(entry: any): void {}`, filename: "src/modules/ledger/core/post.ts", errors: [{ messageId: "types" }] }],
});
