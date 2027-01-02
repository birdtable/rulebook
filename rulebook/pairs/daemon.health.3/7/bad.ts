import { spawnSync } from "node:child_process";

export function up(device: string): boolean {
  return spawnSync("smartctl", ["-H", device]).status === 0;
}
