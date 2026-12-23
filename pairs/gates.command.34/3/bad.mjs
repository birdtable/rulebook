import { execFileSync } from "node:child_process";

export const tracked = (cwd) => execFileSync("git", ["ls-files"], { cwd, encoding: "utf8" });
