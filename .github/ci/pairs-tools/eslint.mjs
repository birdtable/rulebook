// Runs one example pair through ESLint with the preset's own entry for the rule: the bad file must be found
// by that rule with the expected message, and the good file must be clean. pairs-tools.sh copies this file
// beside the installed packages and places each side at the binding's pair_path below <work>/<side>.
//   node eslint.mjs <preset> <work> <rule key> <pair_path> <expected message>
import { pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import parser from "@typescript-eslint/parser";
import i18next from "eslint-plugin-i18next";
import react from "eslint-plugin-react";

const [presetPath, work, key, pairPath, expected] = process.argv.slice(2);
const { default: preset } = await import(pathToFileURL(presetPath));
const entry = preset.rules[key];
if (entry === undefined) throw new Error(`the preset has no entry for ${key}`);

const lint = async (side) => {
  const eslint = new ESLint({
    cwd: `${work}/${side}`,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.tsx"],
        languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
        plugins: { i18next, react },
        rules: { [key]: entry },
      },
    ],
  });
  const results = await eslint.lintFiles([pairPath]);
  return results.flatMap((r) => r.messages);
};

const show = (m) => `${m.fatal ? "fatal" : m.ruleId} at ${m.line}:${m.column}: ${m.message}`;
const bad = await lint("bad");
const good = await lint("good");
const red = bad.length > 0 && bad.every((m) => m.ruleId === key && m.message.includes(expected));
console.log(`  options: ${JSON.stringify(entry)}`);
console.log(`  bad:  ${red ? "red" : "NOT AS EXPECTED"} ${bad.map(show).join(" | ") || "no message"}`);
console.log(`  good: ${good.length === 0 ? "clean" : `NOT CLEAN ${good.map(show).join(" | ")}`}`);
process.exit(red && good.length === 0 ? 0 : 1);
