export const close = (id: string) => new DeleteCommand({ TableName: table, Key: { id } });
