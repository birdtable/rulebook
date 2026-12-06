async function g(): Promise<void> {}
export async function f(): Promise<void> { await g(); }
