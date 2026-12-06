export function f(): void { try { g(); } catch (e) { throw e; } }
function g(): void {}
