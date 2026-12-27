export const f = (a: number[]): string[] => a.reduce((s, x) => [...s, String(x)], [] as string[]);
