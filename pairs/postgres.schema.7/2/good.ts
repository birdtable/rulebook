export const rename = (name: string) => db.update(users).set({ name, updatedAt: new Date() });
export const remember = (createdAt: Date) => draft.set({ createdAt });
export const insert = (createdAt: Date) => db.insert(users).values({ createdAt });
