export function total(lines: number[]): number {
  if (lines.length === 0) throw new Error("order has no lines");
  return lines.reduce((sum, line) => sum + line, 0);
}

export function order(raw: unknown): Order {
  return raw as Order;
}
