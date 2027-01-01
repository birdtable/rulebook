import { spawnSync } from "node:child_process";

export function up(host: string): boolean {
  return spawnSync("ssh", [host, "true"]).status === 0;
}
