import type { Logger } from "./log.js";

export function start(log: Logger, port: number): void {
  log.info({ event: 1001, port });
}
