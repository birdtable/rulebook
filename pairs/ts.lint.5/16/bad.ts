export function f(): unknown { try { return 1; } catch (e) { e = 2; return e; } }
