import { execFileSync } from "node:child_process";
import { withoutGit } from "./env.mjs";

export const tracked = (cwd) => execFileSync("git", ["ls-files"], { cwd, env: withoutGit(process.env), encoding: "utf8" });
