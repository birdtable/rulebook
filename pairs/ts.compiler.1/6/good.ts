export function host(env: Record<string, string>): string | undefined {
  return env["HOST"];
}
