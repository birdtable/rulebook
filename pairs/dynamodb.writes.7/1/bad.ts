export const forget = (id: string) => new DeleteCommand({ TableName: auditTable, Key: { id } });
