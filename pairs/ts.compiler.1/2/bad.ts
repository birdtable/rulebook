export function first(list: number[]): number | undefined {
  outer: for (const n of list) {
    return n;
  }
  return undefined;
}
