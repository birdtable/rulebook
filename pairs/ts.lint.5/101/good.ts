export const f = (p: Promise<number>): Promise<unknown> => p.catch((e: unknown) => e);
