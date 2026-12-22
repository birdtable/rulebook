// The template lint for .astro files, written by hand: ESLint reads them through
// astro-eslint-parser. A project adds these entries to its own flat config, and lists the files
// that may use is:inline in a later entry that sets the rule again without that selector.
import * as tsParser from "@typescript-eslint/parser";
import * as astroParser from "astro-eslint-parser";

export default [
  {
    files: ["**/*.astro"],
    languageOptions: {
      parser: astroParser,
      parserOptions: {
        parser: tsParser,
        extraFileExtensions: [".astro"],
        sourceType: "module",
      },
    },
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.namespace.name='is'][name.name.name='inline']",
          message: "is:inline is used only where the project exempts the file.",
        },
        {
          selector: "JSXAttribute[name.namespace.name='client']",
          message: "A client island directive (client:*) is not used.",
        },
      ],
    },
  },
];
