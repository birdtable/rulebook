import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import parser from "@typescript-eslint/parser";
import { type Linter, RuleTester } from "eslint";
import { inlineDirective } from "../src/inline-directive/index.ts";
import "./tester.ts";

// Loaded untyped: the parser's own declarations do not typecheck against estree's.
const name: string = "astro-eslint-parser";
const astroParser = (await import(name)) as Linter.Parser;

const astro = new RuleTester({
  languageOptions: { parser: astroParser, parserOptions: { parser, extraFileExtensions: [".astro"] }, sourceType: "module" },
});

// A repository with a site below its root, as ESLint run in the site's folder sees it.
const repo = mkdtempSync(path.join(tmpdir(), "inline-directive-"));
mkdirSync(path.join(repo, ".git"));
const at = (file: string) => path.join(repo, file);

const filename = at("src/components/Ready.astro");
const layout = at("src/layouts/Base.astro");
// The same layout in a project below the repository's root.
const below = at("apps/site/src/layouts/Base.astro");
const options = [{ exempt: ["src/layouts/Base.astro"] }];
const inline = (element: string) => ({ messageId: "inline", data: { element } });

astro.run("inline-directive", inlineDirective, {
  valid: [
    { code: `<script>run();</script>`, filename },
    { code: `<style>a { color: var(--ink); }</style>`, filename },
    { code: `<p>Never write is:inline here.</p>`, filename },
    { code: `<!-- is:inline -->\n<p>a</p>`, filename },
    { code: `---\n// is:inline\nconst a = "is:inline";\n---\n<p title="is:inline">{a}</p>`, filename },
    // Other directives of the same namespace, and the same name in another.
    { code: `<style is:global>a {}</style>`, filename },
    { code: `<div client:inline />`, filename },
    // The listed layout, by its path and by a glob.
    { code: `<script is:inline>run();</script>`, filename: layout, options },
    { code: `<script is:inline>run();</script>`, filename: layout, options: [{ exempt: ["src/layouts/*.astro"] }] },
    // A project below the repository's root: the glob is written from the root.
    { code: `<script is:inline>run();</script>`, filename: below, options: [{ exempt: ["apps/site/src/layouts/Base.astro"] }] },
    // The rule is of .astro files alone.
    { code: `const a = <script is:inline />;`, filename: at("src/a.tsx") },
  ],
  invalid: [
    { code: `<script is:inline>run();</script>`, filename, errors: [inline("script")] },
    { code: `<script is:inline>run();</script>`, filename, options, errors: [inline("script")] },
    { code: `<script is:inline={true}>run();</script>`, filename, errors: [inline("script")] },
    { code: `<style is:inline>a {}</style>`, filename, errors: [inline("style")] },
    { code: `---\nconst cond = true;\n---\n<div>{cond && <script is:inline>run();</script>}</div>`, filename, errors: [inline("script")] },
    { code: `<Widget is:inline />`, filename, errors: [inline("Widget")] },
    { code: `<script is:inline>run();</script>`, filename: at("src/layouts/Other.astro"), options, errors: [inline("script")] },
    // A glob is matched from the repository's root, not from the project's folder.
    { code: `<script is:inline>run();</script>`, filename: below, options, errors: [inline("script")] },
  ],
});
