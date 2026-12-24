async function p(): Promise<boolean> { return true; }
export const xs = [1, 2].filter(() => p());
