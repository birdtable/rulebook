export const one = (db: Db, id: string) => db.send(new QueryCommand(byId(id)));
export const pages = (client: Db, id: string) => paginateQuery({ client }, byId(id));
