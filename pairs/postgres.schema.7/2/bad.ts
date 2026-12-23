export const rename = (name: string, createdAt: Date) => db.update(users).set({ name, createdAt });
export const touch = () => db.update(users).set({ created_at: new Date() }).where(eq(users.id, id));
