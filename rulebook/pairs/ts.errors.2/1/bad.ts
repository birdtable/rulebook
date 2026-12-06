export function f(): void { try { g(); } catch (e) { throw new Error("g failed"); } }
function g(): void {}
