export function greet(user: Record<string, unknown>): string {
  return `hello ${String(user["id"])}`;
}
