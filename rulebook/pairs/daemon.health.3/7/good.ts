import { spawnSync } from "node:child_process";

export function up(device: string): boolean {
  return spawnSync("smartctl", ["-n", "standby", "-H", device]).status === 0;
}

export function read(words: string[]): boolean {
  return spawnSync("smartctl", words).status === 0;
}
