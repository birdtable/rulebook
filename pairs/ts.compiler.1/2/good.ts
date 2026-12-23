export function first(list: number[][]): number | undefined {
  outer: for (const row of list) {
    for (const n of row) {
      if (n > 0) return n;
      continue outer;
    }
  }
  return undefined;
}
