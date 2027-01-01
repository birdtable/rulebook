import { once } from "node:events";

// background asks while a frame is drawn, and waits a fifth of a second at most.
export async function background(): Promise<string> {
  const answer = once(process.stdin, "data", { signal: AbortSignal.timeout(200) });
  process.stdout.write("\x1b]11;?\x07");
  return String(await answer);
}
