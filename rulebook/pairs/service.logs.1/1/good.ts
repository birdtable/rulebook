import type { Logger } from "./log";

export function start(log: Logger, port: number): void {
  log.info({ event: 1001, port });
}
