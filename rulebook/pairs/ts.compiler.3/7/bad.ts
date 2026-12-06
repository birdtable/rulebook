export function f(n: number): string {
  let s = "";
  switch (n) {
    case 1: s = "one";
    default: s += "other";
  }
  return s;
}
