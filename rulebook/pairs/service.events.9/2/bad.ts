export const row = (userId: string, email: string) => ({ userId, email });

export const write = (actorEmail: string) => db.query("INSERT INTO audit (actor) VALUES ($1)", { actorEmail });
