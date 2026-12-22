export function f(): unknown { try { return 1; } catch (e) { const seen = e; return seen; } }
