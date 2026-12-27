export function f(): void { try { g(); } catch { throw new Error("g failed"); } }
function g(): void {}
