export async function f(): Promise<number> { try { return await Promise.resolve(1); } catch { return 0; } }
