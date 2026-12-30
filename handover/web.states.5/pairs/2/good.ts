export const depthOf = (s: Stats) => s.depth ?? notRead("depth");
export const total = (rows: Row[]) => rows.reduce((n, r) => n + (r.size ?? 0), 0);
