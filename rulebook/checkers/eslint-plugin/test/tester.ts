// tester is ESLint's RuleTester run by Vitest, with the TypeScript parser, so
// each rule's cases read as TypeScript source.
import { RuleTester } from "eslint";
import parser from "@typescript-eslint/parser";
import { afterAll, describe, it } from "vitest";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;
RuleTester.afterAll = afterAll;

export const tester = new RuleTester({
  languageOptions: { parser, ecmaVersion: "latest", sourceType: "module" },
});
