import type { Clock } from "./clock.js";

export const stamp = (clock: Clock) => ({ at: clock.now() });
