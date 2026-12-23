export function f(): void { try { g(); } catch (e) { throw new Error("g failed", { cause: e }); } }
function g(): void {}
