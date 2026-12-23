import type { Clock } from "./clock";

export const stamp = (clock: Clock) => ({ at: clock.now() });
