import { once } from "node:events";

// background asks while a frame is drawn, and waits for ever where the terminal never answers.
export async function background(): Promise<string> {
  const answer = once(process.stdin, "data");
  process.stdout.write("\x1b]11;?\x07");
  return String(await answer);
}
