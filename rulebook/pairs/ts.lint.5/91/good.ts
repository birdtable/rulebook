export const f = (a: number[]): string[] => a.reduce<string[]>((s, x) => [...s, String(x)], []);
